// Refresh from integrity-checked npm archives, including platforms npm ci skips.
// Ordinary builds check the recorded inputs and outputs without network access.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

interface Package {
  version: string
  license: string
  integrity: string
  resolved: string
  dev?: boolean
  optional?: boolean
}
const read = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const lock = JSON.parse(read('package-lock.json'))
const root = lock.packages['']
const pkg = JSON.parse(read('package.json'))
for (const key of ['dependencies', 'devDependencies', 'license', 'version'])
  assert.deepEqual(pkg[key], root[key], 'Update the lockfile before generating notices')
const packages = Object.entries<Package>(lock.packages)
  .filter(([path]) => path)
  .map(([path, dep]) => {
    const name = path.split('node_modules/').at(-1)!
    const id = name + '@' + dep.version
    const direct =
      path === 'node_modules/' + name && (root.dependencies[name] || root.devDependencies[name])
    assert(
      dep.license && dep.integrity?.startsWith('sha512-'),
      'Review license and integrity for ' + id,
    )
    const scope = [dep.dev ? 'Development' : 'Runtime', direct ? 'direct' : 'transitive']
    if (dep.optional) scope.push('optional')
    return { ...dep, id, name, scope: scope.join(', ') }
  })

const appendix = 'docs/dependency-licenses.txt'
const notices = 'THIRD_PARTY_NOTICES.md'
const marker = '<!-- generated inventory -->'
const current = read(notices)
assert(current.includes(marker))
const credits = read('public/licenses.txt').trimEnd()
const normalize = (s: string) => s.replace(/[ \t]+$/gm, '').trim()
const legal =
  /(?:^|\/)(?:licen[cs]e|notice|third[-_ ]?party|copyright|copying|patents)[^/]*$|\.license$/i

async function collect(dep: (typeof packages)[number]) {
  const url = new URL(dep.resolved)
  assert.equal(url.origin, 'https://registry.npmjs.org')
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60000) })
  assert(response.ok, 'Registry failed for ' + dep.id)
  const input = Buffer.from(await response.arrayBuffer())
  assert.equal(
    'sha512-' + createHash('sha512').update(input).digest('base64'),
    dep.integrity,
    dep.id,
  )
  // Read specific text files on stdout. Never unpack paths or run package scripts.
  const tar = (...args: string[]) =>
    execFileSync('tar', args, { input, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const readMember = (path: string) => tar('-xOzf', '-', path).replaceAll('\r\n', '\n')
  // DefinitelyTyped tarballs may have versioned root directories.
  const entries = tar('-tzf', '-').split(/\r?\n/)
  const root = entries.find((p) => /^[^/]+\/package\.json$/.test(p))?.split('/')[0]
  assert(root && /^[a-z0-9][a-z0-9._ -]*$/i.test(root), dep.id)
  const manifest = JSON.parse(readMember(root + '/package.json'))
  assert.equal(manifest.name + '@' + manifest.version, dep.id)
  assert.equal(manifest.license, dep.license, dep.id)
  const paths = entries.filter((p) => p.startsWith(root + '/') && legal.test(p)).sort()
  assert(paths.length, 'No upstream notices found for ' + dep.id)
  return paths.map((path) => {
    const body = normalize(readMember(path))
    assert(body && !body.includes('\0'), 'Review ' + dep.id + '/' + path)
    if (!dep.dev || dep.name === 'vite') {
      const notice =
        dep.name === 'vite'
          ? body.split('# Licenses of bundled dependencies')[0].split('MIT License\n').at(-1)!
          : body
      assert(
        normalize(credits).includes(notice.trim()),
        'Refresh public/licenses.txt for ' + dep.id,
      )
    }
    return { source: dep.id + '/' + path.slice(root.length + 1), body }
  })
}

async function generate() {
  const groups = new Map<string, string[]>()
  for (let i = 0; i < packages.length; i += 4) {
    const files = await Promise.all(packages.slice(i, i + 4).map(collect))
    for (const { body, source } of files.flat()) {
      const names = groups.get(body) ?? []
      names.push(source)
      groups.set(body, names)
    }
  }
  const blocks = [
    'Snowshift | npm license texts and notices\nGenerated with npm run notices. Identical texts are grouped.',
  ]
  for (const [body, names] of groups)
    blocks.push('='.repeat(76) + '\n' + names.join('\n') + '\n\n' + body)
  return blocks.join('\n\n') + '\n'
}

const check = process.argv.includes('--check')
const texts = check ? read(appendix) : await generate()
const fingerprint = createHash('sha256')
  .update(JSON.stringify(packages))
  .update(texts)
  .digest('hex')
const rows = packages.map(
  ({ name, version, scope, license }) =>
    `| [${name}](https://www.npmjs.com/package/${name}/v/${version}) | ${version} | ${scope} | ${license} |`,
)
const result = [
  current.split(marker)[0].trimEnd(),
  '',
  marker,
  '<!-- Packages and license appendix SHA-256 ' + fingerprint + ' -->',
  '',
  '## Locked packages',
  '',
  'Generated by `npm run notices` from the npm lockfile and publisher archives.',
  '',
  '| Package | Version | Use | SPDX license |',
  '| --- | --- | --- | --- |',
  ...rows,
  '',
  '## Browser licenses and asset credits',
  '',
  'The site also serves this section as `licenses.txt`.',
  '',
  '```text',
  normalize(credits),
  '```',
  '',
].join('\n')
if (check) {
  if (result !== current)
    throw new Error('Stale notices. Run npm run notices and review the changes.')
} else {
  writeFileSync(appendix, texts)
  writeFileSync(notices, result)
}
console.log(
  (check ? 'Checked ' : 'Generated ') + packages.length + ' package notices and browser credits.',
)
