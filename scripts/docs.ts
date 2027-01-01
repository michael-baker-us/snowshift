// Check the repository's inline links, gallery references and documented scripts offline.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
const files = ['.', 'art', 'docs', '.github', '.github/ISSUE_TEMPLATE'].flatMap((dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => resolve(dir, name)),
)
const read = (file: string) => readFileSync(file, 'utf8')
const repo = 'https://github.com/michael-baker-us/snowshift/blob/main/'
const errors: string[] = []
let checked = 0
for (const file of files) {
  const source = read(file)
  const body = source.replace(/^(?:```|~~~)[\s\S]*?^(?:```|~~~)\s*$/gm, '')
  const report = (message: string) => errors.push(relative('.', file) + ' → ' + message)

  for (const [, name] of source.matchAll(/\bnpm run ([\w:-]+)/g))
    if (!Object.hasOwn(scripts, name)) report('unknown script ' + name)

  const refs = new Map([...body.matchAll(/^\[([^\]]+)\]:\s+(\S+)/gm)].map((m) => [m[1], m[2]]))
  for (const [, key] of body.matchAll(/\]\[([^\]]+)\]/g))
    if (!refs.has(key)) report('missing reference ' + key)

  const targets = [...refs.values()]
  for (const [, url] of body.matchAll(/(?:\]\(|<img [^>]*?src=")([^)"\s]+)/g)) targets.push(url)
  for (const url of targets) {
    const own = url.startsWith(repo)
    if (!own && /^https?:\/\//.test(url)) continue
    const [path, fragment] = decodeURIComponent(own ? url.slice(repo.length) : url).split('#')
    const target = path ? resolve(own ? '.' : dirname(file), path) : file
    checked++
    if (relative('.', target).startsWith('..') || !existsSync(target)) report(url)
    else if (fragment && target.endsWith('.md')) {
      const headings = [...read(target).matchAll(/^#+\s+(.+)$/gm)].map(([, title]) =>
        title
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, '')
          .replaceAll(' ', '-'),
      )
      if (!headings.includes(fragment)) report(url)
    }
  }
}
if (errors.length) throw new Error(errors.join('\n'))
console.log(`Checked ${checked} local links and npm scripts in ${files.length} Markdown files.`)
