import { execFile } from 'node:child_process'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

import { app, dialog, shell } from 'electron'

import { getApplicationId } from '@main/utils/appEdition'

const execute = promisify(execFile)
const opts = { timeout: 30000, windowsHide: true, env: { ...process.env, LC_ALL: 'C' } }

// MEA:manual-update-download An invalid or unexpected signer must never enter the unsigned path.
export function installerTrust(installed: string, incoming: string, pinned = '') {
  const expected = pinned.trim() || installed
  if (!incoming && !expected) return 'unsigned'
  if (!expected || expected !== incoming) throw Error('publisher')
  return 'verified'
}

async function windowsSigner(path: string) {
  const exe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const { stdout } = await execute(
    exe,
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$ErrorActionPreference="Stop"; $sig=Get-AuthenticodeSignature -LiteralPath $env:MEA_VERIFY_PATH; if ($sig.Status -eq "NotSigned"){ "unsigned" } elseif ($sig.Status -eq "Valid"){ $sig.SignerCertificate.Thumbprint } else { throw "invalid signature" }'
    ],
    { ...opts, env: { ...opts.env, MEA_VERIFY_PATH: path } }
  )
  const signer = stdout.trim()
  if (signer === 'unsigned') return ''
  if (!/^[A-F0-9]{40}$/i.test(signer)) throw Error('signature')
  return signer.toUpperCase()
}

async function macTeam(bundle: string) {
  const { stderr } = await execute('/usr/bin/codesign', ['-dv', bundle], opts)
  const team = stderr.match(/^TeamIdentifier=(.+)$/m)?.[1]
  if (team === 'not set' && stderr.includes('Signature=adhoc')) return ''
  if (!team || !/^\w{10}$/.test(team)) throw Error('signature')
  await execute('/usr/bin/codesign', ['--verify', '--strict', bundle], opts)
  return team
}
export function pkgSigner(output: string, code: number) {
  if (code === 1 && /^\s*Status: no signature\s*$/m.test(output)) return ''
  const signer = output.match(/^\s*1\. Developer ID Installer: .+ \(([A-Z0-9]{10})\)\s*$/m)?.[1]
  if (code !== 0 || !signer || !/Status: signed by a certificate trusted by/i.test(output)) throw Error('signature')
  return signer
}
async function macPackageSigner(file: string) {
  const result = await execute('/usr/sbin/pkgutil', ['--check-signature', file], opts).catch((e) => {
    if (e.code === 1) return { stdout: String(e.stdout), code: 1 }
    throw e
  })
  return pkgSigner(result.stdout, 'code' in result ? result.code : 0)
}
const appBundle = () => resolve(app.getAppPath(), '../../..')
export async function confirmInstaller(file: string, version: string, sha: string, http: boolean) {
  if (!app.isPackaged) throw Error('dev')
  const mac = process.platform === 'darwin'
  const installed = mac ? await macTeam(appBundle()) : await windowsSigner(app.getPath('exe'))
  const incoming = mac ? await macPackageSigner(file) : await windowsSigner(file)
  const trust = installerTrust(
    installed,
    incoming,
    mac
      ? import.meta.env.MAIN_VITE_MEA_MAC_TEAM_ID
      : import.meta.env.MAIN_VITE_MEA_WIN_PUBLISHER_THUMBPRINT?.toUpperCase()
  )
  const { response } = await dialog.showMessageBox({
    type: trust === 'unsigned' ? 'warning' : 'question',
    title: '雪浪工匠更新',
    message: '打开系统安装程序？',
    detail: [
      trust === 'unsigned'
        ? '安装包未签名，无法验证发布者。请仅安装来自可信来源的文件。'
        : '已验证安装包签名和发布者。',
      http ? '当前使用 HTTP，请通过独立可信渠道核对下方摘要。' : '',
      '请先保存工作。安装成功后将尝试重新打开应用。',
      version,
      'SHA-256: ' + sha
    ]
      .filter(Boolean)
      .join('\n\n'),
    buttons: ['取消', '打开安装程序'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  })
  return response === 1
}

export async function openInstaller(file: string) {
  const error = await shell.openPath(file)
  if (error) throw Error('launch')
}

// Only relaunch after a new receipt AND the installed app agree on the requested release.
export async function installedMacVersion(version: string) {
  const id = getApplicationId()
  const { stdout } = await execute('/usr/sbin/pkgutil', ['--pkg-info', id], opts)
  if (!stdout.split('\n').includes('version: ' + version)) return false
  const plist = join(appBundle(), 'Contents', 'Info.plist')
  const read = async (key: string) =>
    (await execute('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', plist], opts)).stdout.trim()
  return (await read('CFBundleIdentifier')) === id && (await read('CFBundleShortVersionString')) === version
}
