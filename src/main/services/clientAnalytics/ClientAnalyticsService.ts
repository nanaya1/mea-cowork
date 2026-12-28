import { randomUUID } from 'node:crypto'
import os from 'node:os'

import { app, BrowserWindow, screen } from 'electron'

import { loggerService } from '@logger'
import { BaseService, Injectable, Phase, ServicePhase } from '@main/core/lifecycle'
import { readInstalledVersionCode } from '@main/services/ClientUpdateService'

import { registerClientAuthFailureReporter } from './ClientAnalyticsBridge'
import { ClientAnalyticsReporter } from './ClientAnalyticsReporter'
import { ClientAnalyticsStorage } from './ClientAnalyticsStorage'
import {
  CLIENT_EVENT_SCHEMA_VERSION,
  type AuthFailureCode,
  type AuthFailureStage,
  type ClientEvent,
  type ClientEventBatch,
  type ClientInfo,
  type PersistedAnalyticsState,
  type SystemInfo
} from './types'

const logger = loggerService.withContext('ClientAnalyticsService')
const PERSIST_INTERVAL_MS = 5 * 60 * 1000

function nowIso(): string {
  return new Date().toISOString()
}

function platform(): SystemInfo['platform'] {
  if (process.platform === 'win32') return 'windows'
  if (process.platform === 'darwin') return 'macos'
  if (process.platform === 'linux') return 'linux'
  return 'unknown'
}

function processArch(): SystemInfo['processArch'] {
  if (process.arch === 'x64' || process.arch === 'arm64' || process.arch === 'ia32' || process.arch === 'arm') {
    return process.arch
  }
  return 'other'
}

@Injectable('ClientAnalyticsService')
@ServicePhase(Phase.WhenReady)
export class ClientAnalyticsService extends BaseService {
  private readonly storage = new ClientAnalyticsStorage()
  private readonly reporter = new ClientAnalyticsReporter()
  private analyticsState: PersistedAnalyticsState = { installationId: '', pending: [] }
  private runId = ''
  private startedAtMs = 0
  private foregroundStartedAtMs: number | undefined
  private foregroundDurationMs = 0
  private hasInteraction = false
  private flushPromise: Promise<void> | undefined
  private flushRequested = false
  private previousVersion: string | undefined
  private previousVersionCode: number | undefined

  protected onReady(): void {
    this.analyticsState = this.storage.load()
    this.analyticsState.pending = this.analyticsState.pending.map((batch) => ({
      ...batch,
      events: batch.events.map((event) => ({ ...event, isReplay: true })) as ClientEventBatch['events']
    }))
    this.previousVersion = this.analyticsState.lastVersion
    this.previousVersionCode = this.analyticsState.lastVersionCode
    this.replayInterruptedRun()
    this.beginRun()
    this.registerDisposable(
      registerClientAuthFailureReporter((stage, errorCode) => {
        this.recordAuthFailure(stage, errorCode)
      })
    )
    this.registerElectronListeners()
    this.registerInterval(() => {
      this.persist()
      void this.flush()
    }, PERSIST_INTERVAL_MS)
    void this.flush()
  }

  protected async onStop(): Promise<void> {
    this.stopForegroundClock()
    this.enqueueUsageSummary(false)
    await this.flush()
  }

  private registerElectronListeners(): void {
    const onFocus = () => {
      if (this.foregroundStartedAtMs === undefined) this.foregroundStartedAtMs = Date.now()
    }
    const onBlur = () => this.stopForegroundClock()
    const onCreated = (_event: Electron.Event, window: BrowserWindow) => {
      const onInput = () => {
        this.hasInteraction = true
      }
      window.webContents.on('before-input-event', onInput)
      this.registerDisposable(() => window.webContents.removeListener('before-input-event', onInput))
    }
    app.on('browser-window-focus', onFocus)
    app.on('browser-window-blur', onBlur)
    app.on('browser-window-created', onCreated)
    for (const window of BrowserWindow.getAllWindows()) onCreated(undefined as unknown as Electron.Event, window)
    if (BrowserWindow.getAllWindows().some((window) => window.isFocused())) onFocus()
    this.registerDisposable(() => app.removeListener('browser-window-focus', onFocus))
    this.registerDisposable(() => app.removeListener('browser-window-blur', onBlur))
    this.registerDisposable(() => app.removeListener('browser-window-created', onCreated))
  }

  private beginRun(): void {
    this.runId = randomUUID()
    this.startedAtMs = Date.now()
    this.foregroundStartedAtMs = undefined
    this.foregroundDurationMs = 0
    this.hasInteraction = false
    const event: ClientEvent = {
      eventId: randomUUID(),
      eventType: 'APP_STARTED',
      eventTime: nowIso(),
      isReplay: false,
      properties: this.startProperties()
    }
    this.enqueue({
      schemaVersion: CLIENT_EVENT_SCHEMA_VERSION,
      mode: 'EVENTS',
      installationId: this.analyticsState.installationId,
      runId: this.runId,
      clientInfo: this.clientInfo(),
      systemInfo: this.systemInfo(),
      events: [event]
    })
  }

  private replayInterruptedRun(): void {
    const previous = this.analyticsState.activeRun
    if (!previous) return
    const event: ClientEvent = {
      eventId: randomUUID(),
      eventType: 'APP_USAGE_SUMMARY',
      eventTime: nowIso(),
      isReplay: true,
      properties: {
        runningDurationSec: Math.max(0, Math.floor((Date.now() - Date.parse(previous.startedAt)) / 1000)),
        foregroundDurationSec: previous.foregroundDurationSec,
        hasInteraction: previous.hasInteraction
      }
    }
    this.analyticsState.pending.push(this.batch(previous.runId, event))
    this.analyticsState.activeRun = undefined
    this.persist()
  }

  private enqueueUsageSummary(isReplay: boolean): void {
    if (!this.runId) return
    const runningDurationSec = Math.max(0, Math.floor((Date.now() - this.startedAtMs) / 1000))
    const foregroundDurationSec = Math.min(
      runningDurationSec,
      Math.max(0, Math.floor(this.currentForegroundMs() / 1000))
    )
    this.enqueue(
      this.batch(this.runId, {
        eventId: randomUUID(),
        eventType: 'APP_USAGE_SUMMARY',
        eventTime: nowIso(),
        isReplay,
        properties: { runningDurationSec, foregroundDurationSec, hasInteraction: this.hasInteraction }
      })
    )
    this.analyticsState.activeRun = undefined
    this.persist()
  }

  private recordAuthFailure(stage: AuthFailureStage, errorCode: AuthFailureCode): void {
    if (!this.runId) return
    this.enqueue(
      this.batch(this.runId, {
        eventId: randomUUID(),
        eventType: 'AUTH_PROCESSING_FAILED',
        eventTime: nowIso(),
        isReplay: false,
        properties: { loginFailureStage: stage, errorCode }
      })
    )
    void this.flush()
  }

  private batch(runId: string, event: ClientEvent): ClientEventBatch {
    return {
      schemaVersion: CLIENT_EVENT_SCHEMA_VERSION,
      mode: 'EVENTS',
      installationId: this.analyticsState.installationId,
      runId,
      events: [event]
    }
  }

  private enqueue(batch: ClientEventBatch): void {
    this.analyticsState.pending.push(batch)
    this.persist()
  }

  private async flush(): Promise<void> {
    if (this.flushPromise) {
      this.flushRequested = true
      return this.flushPromise
    }
    this.flushPromise = (async () => {
      do {
        this.flushRequested = false
        let blocked = false
        while (this.analyticsState.pending.length > 0) {
          const batch = this.analyticsState.pending[0]
          try {
            if (!(await this.reporter.send(batch, batch.events[0].eventType === 'AUTH_PROCESSING_FAILED'))) {
              blocked = true
              break
            }
            this.analyticsState.pending.shift()
            this.persist()
          } catch (error) {
            logger.debug('Client analytics upload deferred', error as Error)
            blocked = true
            break
          }
        }
        if (blocked) break
        // Give completion callbacks and concurrent callers a chance to add work.
        await Promise.resolve()
      } while (this.flushRequested || this.analyticsState.pending.length > 0)
    })().finally(() => {
      this.flushPromise = undefined
    })
    return this.flushPromise
  }

  private persist(): void {
    this.analyticsState.activeRun = this.runId
      ? {
          runId: this.runId,
          startedAt: new Date(this.startedAtMs).toISOString(),
          foregroundDurationSec: Math.floor(this.currentForegroundMs() / 1000),
          hasInteraction: this.hasInteraction
        }
      : undefined
    this.analyticsState.lastVersion = app.getVersion()
    this.analyticsState.lastVersionCode = this.clientInfo().versionCode
    this.storage.save(this.analyticsState)
  }

  private currentForegroundMs(): number {
    return (
      this.foregroundDurationMs +
      (this.foregroundStartedAtMs === undefined ? 0 : Date.now() - this.foregroundStartedAtMs)
    )
  }

  private stopForegroundClock(): void {
    if (this.foregroundStartedAtMs === undefined) return
    this.foregroundDurationMs += Date.now() - this.foregroundStartedAtMs
    this.foregroundStartedAtMs = undefined
  }

  private clientInfo(): ClientInfo {
    return { clientVersion: app.getVersion(), versionCode: readInstalledVersionCode() }
  }

  private systemInfo(): SystemInfo {
    const display = (() => {
      try {
        return screen.getPrimaryDisplay()
      } catch {
        return undefined
      }
    })()
    const memoryMB = Math.max(1, Math.floor(os.totalmem() / (1024 * 1024)))
    const cpuCores = Math.max(1, os.cpus().length)
    const locale = app.getLocale().replaceAll('_', '-')
    const appLanguage = /^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8}){0,14}$/.test(locale) ? locale : 'unknown'
    return {
      platform: platform(),
      osVersion: os.release(),
      processArch: processArch(),
      appLanguage,
      cpuCores,
      memoryMB,
      ...(display
        ? {
            screenResolution: `${display.size.width}x${display.size.height}`,
            scaleFactor: display.scaleFactor
          }
        : {})
    }
  }

  private startProperties(): Record<string, string | number | boolean> {
    if (!this.previousVersion || !this.previousVersionCode || this.previousVersion === app.getVersion()) return {}
    if (this.previousVersionCode >= this.clientInfo().versionCode) return {}
    return { fromVersion: this.previousVersion, fromVersionCode: this.previousVersionCode }
  }
}
