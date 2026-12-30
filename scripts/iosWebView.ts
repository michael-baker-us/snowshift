import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { devices } from 'playwright'

export const chromeIOSAgent = devices['iPhone 16 Pro Max'].userAgent.replace(
  /Version\/\S+/,
  'CriOS/161.0.0.0',
)

// Runs only inside an iOS Simulator. No signing identity or phone is needed.
export function installWebView(sim: (...args: string[]) => string, id: string) {
  const dir = mkdtempSync(join(tmpdir(), 'snowshift-'))
  const app = join(dir, 'TestBrowser.app')
  const bundle = 'local.snowshift.test-' + randomUUID()
  try {
    mkdirSync(app)
    writeFileSync(
      join(app, 'Info.plist'),
      `<plist version="1.0"><dict>
      <key>CFBundleIdentifier</key><string>${bundle}</string>
      <key>CFBundleExecutable</key><string>TestBrowser</string>
      <key>CFBundlePackageType</key><string>APPL</string>
      <key>CFBundleVersion</key><string>1</string>
      <key>UILaunchScreen</key><dict/>
      <key>UIDeviceFamily</key><array><integer>1</integer></array>
      <key>CADisableMinimumFrameDurationOnPhone</key><true/>
      <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
    </dict></plist>`,
    )
    const sdk = ['--sdk', 'iphonesimulator']
    const path = execFileSync('xcrun', [...sdk, '--show-sdk-path'], { encoding: 'utf8' }).trim()
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
    execFileSync('xcrun', [
      ...sdk,
      'swiftc',
      '-parse-as-library',
      '-target',
      arch + '-apple-ios17.0-simulator',
      '-sdk',
      path,
      '-o',
      join(app, 'TestBrowser'),
      'scripts/iosWebView.swift',
    ])
    execFileSync('codesign', ['--force', '--sign', '-', app])
    sim('install', id, app)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  return {
    open(url: string) {
      sim('launch', '--terminate-running-process', id, bundle, url, chromeIOSAgent)
    },
    remove: () => sim('uninstall', id, bundle),
  }
}
