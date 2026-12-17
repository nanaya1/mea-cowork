import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rename, rm, rmdir } from 'node:fs/promises'
import { join } from 'node:path'

import { app, shell } from 'electron'

import { application } from '@application'
import { WindowType } from '@main/core/window/types'
import { getAppEdition } from '@main/utils/appEdition'
import type { UpdateCommand, UpdateState } from '@shared/types/clientUpdate'

import { parsePolicy, transferPackage } from './clientDistribution'
import { confirmInstaller, installedMacVersion, openInstaller } from './clientInstaller'

// MEA:manual-update-download Only the build-selected enterprise origin may supply installers.
export function readInstalledVersionCode() {
  const metadata: { versionCode?: unknown } = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8'))
  const code = metadata.versionCode
  if (typeof code !== 'number' || !Number.isInteger(code) || code < 1 || code > 2147483647) throw Error('versionCode')
  return code
}

export function updateServiceRoot(raw: string) {
  const url = new URL(raw)
  if (url.username || url.password || url.search || url.hash || !['http:', 'https:'].includes(url.protocol))
    throw Error('config')
  return url.href.replace(/\/+$/, '') + '/'
}

function configuration() {
  const raw = import.meta.env.MAIN_VITE_MEA_UPDATE_URL || import.meta.env.MAIN_VITE_ORG_SERVER_BASE_URL
  const code = readInstalledVersionCode()
  const platform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : ''
  const arch = process.arch
  if (
    !platform ||
    !['x64', 'arm64'].includes(arch) ||
    (platform === 'windows' && (arch !== 'x64' || 'PORTABLE_EXECUTABLE_DIR' in process.env))
  )
    throw Error('platform')
  if (!raw || getAppEdition() !== (import.meta.env.MAIN_VITE_MEA_UPDATE_EDITION || 'global')) throw Error('config')
  const root = updateServiceRoot(raw)
  const key = createHash('sha256')
    .update(JSON.stringify([root, platform, arch, code, getAppEdition()]))
    .digest('hex')
  return { root, code, platform, arch, cache: join(app.getPath('userData'), 'update-' + key + '.json') }
}
const empty = { version: '', notes: '', size: 0, target: '', received: 0, message: '' }
export class ClientUpdateService {
  constructor(
    private readonly config: () => {
      platform: string
      arch: string
      root: string
      code: number
      cache: string
    } = configuration
  ) {}
  private state: UpdateState = {
    ...empty,
    revision: 0,
    reminderDismissed: false,
    phase: 'idle',
    required: false,
    automatic: false,
    autoDownload: false
  }
  private watching = 0
  private generation = 0
  private busy = false
  private watchInstallation(version: string) {
    const generation = ++this.generation
    this.watching = generation
    const until = Date.now() + 15 * 60_000
    const tick = async () => {
      if (this.watching !== generation) return
      if (Date.now() > until) {
        this.watching = 0
        this.send({ message: '未确认安装完成。如已安装，请手动重新启动。' })
        return
      }
      const installed = await installedMacVersion(version).catch(() => false)
      if (this.watching !== generation) return
      if (!installed) {
        setTimeout(tick, 3000).unref()
        return
      }
      this.watching = 0
      this.send({ phase: 'current', message: '已检测到新版本。若未重启，请保存工作后手动重新打开。' })
      await application.quitForInstalledUpdate()
    }
    setTimeout(tick, 3000).unref()
  }
  private last = 0
  private instance = ''
  private file = ''
  private task?: AbortController
  private readonly dismissedReminders = new Set<string>()
  private readonly dismissedInstallReminders = new Set<string>()
  private dismissed = ''
  private cache = ''
  private send(patch: Partial<UpdateState>) {
    this.state = { ...this.state, ...patch, revision: this.state.revision + 1 }
    const dismissed = this.state.phase === 'ready' ? this.dismissedInstallReminders : this.dismissedReminders
    this.state.reminderDismissed = !this.state.required && dismissed.has(this.state.target)
    application.get('IpcApiService').broadcastToType(WindowType.Main, 'app.client_update.changed', this.state)
  }
  private persist() {
    writeFileSync(
      this.cache,
      JSON.stringify({ required: this.state.required, instance: this.instance, autoDownload: this.state.autoDownload }),
      { mode: 0o600 }
    )
  }
  async run(input: UpdateCommand) {
    const { action } = input
    if (action === 'status') return this.state
    if (action === 'dismiss' || action === 'dismiss_ready') {
      if (!this.state.required && input.target === this.state.target) {
        const dismissed = action === 'dismiss_ready' ? this.dismissedInstallReminders : this.dismissedReminders
        dismissed.add(input.target)
        this.send({})
      }
      return this.state
    }
    if (action === 'cancel') {
      this.task?.abort()
      return this.state
    }
    if (action === 'stop_waiting' && this.watching) {
      this.watching = 0
      this.send({ phase: 'ready', message: '已停止等待安装结果。若已安装，请手动重启。' })
      return this.state
    }
    if (action === 'stop_waiting' || this.busy || this.watching) return this.state
    const automatic = action === 'startup' || action === 'poll'
    if (automatic && Date.now() - this.last < 30000) return this.state
    this.busy = true
    try {
      const { root, platform, arch, code, cache } = this.config()
      if (!this.cache) {
        if (existsSync(cache)) {
          const saved = JSON.parse(readFileSync(cache, 'utf8'))
          this.instance = String(saved.instance || '')
          this.send({ required: saved.required === true, autoDownload: saved.autoDownload === true, automatic: true })
        }
        this.cache = cache
      }
      if (action === 'autoDownload') {
        this.send({ autoDownload: input.enabled })
        this.persist()
        return this.state
      }
      const enabled = application.get('PreferenceService').get('app.dist.auto_update.enabled')
      if (action === 'poll' && !enabled && !this.state.required) return this.state
      this.last = Date.now()
      const previous = this.state.target
      this.send({ phase: 'checking', automatic, message: '' })
      const query = new URLSearchParams({ platform, arch, channel: 'stable', currentVersionCode: String(code) })
      const response = await fetch(root + 'api/v1/client/version/check?' + query, {
        redirect: 'error',
        signal: AbortSignal.timeout(15000)
      })
      if (!response.ok) throw Error('check')
      const result = parsePolicy(await response.json(), platform, arch, code)
      this.instance = result.instance
      if (!result.pkg) {
        this.file = ''
        this.send({ ...empty, phase: 'current', message: result.message, required: false })
        this.persist()
        return this.state
      }
      const { pkg, target, required, notes, version } = result
      if (previous !== target) this.file = ''
      this.send({
        phase: this.file ? 'ready' : 'available',
        target,
        required,
        notes,
        version,
        installer: pkg.packageType,
        size: pkg.fileSize,
        received: this.file ? pkg.fileSize : 0
      })
      this.persist()
      if ('target' in input && input.target !== target) {
        this.send({ message: '分发版本已变化，请重新确认。' })
        return this.state
      }
      if (this.file) {
        if (action === 'reveal' || action === 'install') {
          if (action === 'install') {
            if (input.target !== previous || pkg.packageType === 'dmg') return this.state
            try {
              if (!(await confirmInstaller(this.file, version, pkg.sha256, root.startsWith('http:')))) return this.state
            } catch {
              this.send({ message: '无法验证安装包签名或发布者，已停止安装。请联系管理员。', phase: 'error' })
              return this.state
            }
            const fresh = await fetch(root + 'api/v1/client/version/check?' + query, {
              redirect: 'error',
              signal: AbortSignal.timeout(15000)
            })
            if (!fresh.ok || parsePolicy(await fresh.json(), platform, arch, code).target !== target)
              throw Error('withdrawn')
          }
          const hash = createHash('sha256')
          try {
            for await (const chunk of createReadStream(this.file)) hash.update(chunk)
          } catch {
            this.file = ''
            throw Error('integrity')
          }
          if (hash.digest('hex') !== pkg.sha256) {
            this.file = ''
            throw Error('integrity')
          }
          if (action === 'reveal') shell.showItemInFolder(this.file)
          else {
            if (platform === 'macos' && app.getVersion() === version) {
              this.send({ message: '同名版本请使用手动安装。' })
              return this.state
            }
            try {
              await openInstaller(this.file)
            } catch {
              this.send({ message: '无法打开系统安装程序，请检查系统安全提示。' })
              return this.state
            }
            if (platform === 'macos') {
              this.watchInstallation(version)
              this.send({
                phase: 'installing',
                message:
                  '请在系统安装器中完成安装。保留应用运行，检测到新版本后将重新启动。若取消安装，请点击停止等待。'
              })
            } else {
              this.send({ message: '请按向导完成安装。若未自动启动，请手动打开雪浪工匠。' })
              application.quit()
            }
          }
        }
        return this.state
      }
      if (action !== 'download' && !(automatic && enabled && this.state.autoDownload && this.dismissed !== target))
        return this.state
      await this.download(root, pkg)
    } catch (e) {
      const reason = e instanceof Error ? e.message : ''
      this.send({
        automatic,
        phase: 'error',
        received: 0,
        message:
          reason === 'versionCode'
            ? '此安装包未配置有效版本码，请联系管理员获取新版安装包。'
            : reason === 'platform'
              ? '此安装类型暂不支持应用内更新。'
              : reason === 'config' || !this.cache
                ? '未配置可信更新地址、发行版或版本码，请联系管理员。'
                : reason === 'integrity'
                  ? '安装包校验失败，请重新下载。'
                  : '更新检查或下载失败，请检查网络后重试。'
      })
    } finally {
      this.busy = false
    }
    return this.state
  }
  private async download(
    root: string,
    pkg: { downloadPath: string; packageType: string; fileSize: number; sha256: string }
  ) {
    const dir = await mkdtemp(join(app.getPath('downloads'), 'MEA-Cowork-'))
    const part = join(dir, 'download.part')
    const task = (this.task = new AbortController())
    let timeout = setTimeout(() => task.abort('timeout'), 90000)
    let last = 0
    try {
      this.send({ phase: 'downloading', received: 0 })
      const response = await fetch(root + pkg.downloadPath, { redirect: 'error', signal: task.signal })
      await transferPackage(response, part, pkg.fileSize, pkg.sha256, task.signal, (received) => {
        clearTimeout(timeout)
        timeout = setTimeout(() => task.abort('timeout'), 90000)
        if (Date.now() - last > 250) {
          this.send({ received })
          last = Date.now()
        }
      })
      task.signal.throwIfAborted()
      const file = join(dir, 'MEA-Cowork-' + pkg.sha256.slice(0, 12) + '.' + pkg.packageType)
      await rename(part, file)
      this.file = file
      this.send({ phase: 'ready', received: pkg.fileSize })
    } catch (e) {
      await rm(part, { force: true })
      await rmdir(dir).catch(() => {})
      if (!task.signal.aborted || task.signal.reason === 'timeout') throw e
      this.dismissed = this.state.target
      this.send({ phase: 'available', received: 0, message: '下载已取消' })
    } finally {
      clearTimeout(timeout)
      this.task = undefined
    }
  }
}
export const clientUpdateService = new ClientUpdateService()
