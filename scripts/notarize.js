require('dotenv').config()
const { notarize } = require('@electron/notarize')

const { createHash } = require('node:crypto')
const { createReadStream, promises: fs } = require('node:fs')
const path = require('node:path')

// Hash the final executable after resource editing and signing, separately for each architecture.
async function writeRuntimeChecksums({ appOutDir, packager }) {
  const files = {
    exe: `${packager.appInfo.productFilename}.exe`,
    snapshot: 'snapshot_blob.bin',
    context: 'v8_context_snapshot.bin',
    asar: 'resources/app.asar'
  }
  const lines = ['[SHA256]']
  for (const [key, name] of Object.entries(files)) {
    const file = path.join(appOutDir, name)
    const stat = await fs.stat(file)
    if (!stat.isFile() || !stat.size) throw new Error(`Invalid Windows runtime file: ${file}`)
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    lines.push(`${key}=${hash.digest('hex')}`)
  }
  await fs.writeFile(path.join(appOutDir, 'resources', 'runtime-checksums.ini'), lines.join('\r\n') + '\r\n')
}

exports.default = async function notarizing(context) {
  if (context.electronPlatformName === 'win32') {
    return writeRuntimeChecksums(context)
  }
  if (context.electronPlatformName !== 'darwin') {
    return
  }

  if (!process.env.APPLE_ID || !process.env.APPLE_APP_SPECIFIC_PASSWORD || !process.env.APPLE_TEAM_ID) {
    return
  }

  const appName = context.packager.appInfo.productFilename
  const appPath = `${context.appOutDir}/${appName}.app`

  await notarize({
    appPath,
    appBundleId: context.packager.appInfo.macBundleIdentifier,
    appleId: process.env.APPLE_ID,
    appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
    teamId: process.env.APPLE_TEAM_ID
  })

  console.log('  • Notarized app:', appPath)
}
