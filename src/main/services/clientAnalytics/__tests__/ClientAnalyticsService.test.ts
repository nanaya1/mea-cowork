import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const deps = vi.hoisted(() => {
  type Listener = (...args: unknown[]) => void
  const makeEmitter = () => {
    const listeners = new Map<string, Set<Listener>>()
    return {
      on(event: string, listener: Listener) {
        const current = listeners.get(event) ?? new Set<Listener>()
        current.add(listener)
        listeners.set(event, current)
      },
      removeListener(event: string, listener: Listener) {
        listeners.get(event)?.delete(listener)
      },
      emit(event: string, ...args: unknown[]) {
        for (const listener of listeners.get(event) ?? []) listener(...args)
      }
    }
  }

  return {
    app: Object.assign(makeEmitter(), {
      getVersion: () => '1.2.0',
      getLocale: () => 'zh-CN'
    }),
    browserWindow: Object.assign(makeEmitter(), {
      isFocused: () => false,
      webContents: makeEmitter()
    }),
    storageState: {
      installationId: 'installation-1',
      lastVersion: '1.1.0',
      lastVersionCode: 1,
      pending: [] as unknown[],
      activeRun: undefined as
        | { runId: string; startedAt: string; foregroundDurationSec: number; hasInteraction: boolean }
        | undefined
    },
    savedStates: [] as unknown[],
    sentBatches: [] as unknown[],
    anonymousFlags: [] as boolean[],
    authFailureReporter: undefined as ((stage: string, errorCode: string) => void) | undefined
  }
})

vi.mock('electron', () => ({
  app: deps.app,
  BrowserWindow: { getAllWindows: () => [deps.browserWindow] },
  screen: { getPrimaryDisplay: () => ({ size: { width: 1920, height: 1080 }, scaleFactor: 2 }) }
}))

vi.mock('@logger', () => ({ loggerService: { withContext: () => ({ debug: vi.fn(), error: vi.fn() }) } }))
vi.mock('@main/core/lifecycle', () => ({
  BaseService: class {
    registerDisposable<T>(value: T): T {
      return value
    }

    registerInterval(): () => void {
      return () => undefined
    }
  },
  Injectable: () => () => undefined,
  Phase: { WhenReady: 'WhenReady' },
  ServicePhase: () => () => undefined
}))
vi.mock('@main/services/ClientUpdateService', () => ({ readInstalledVersionCode: () => 2 }))
vi.mock('../ClientAnalyticsStorage', () => ({
  ClientAnalyticsStorage: class {
    load() {
      return deps.storageState
    }

    save(state: unknown) {
      deps.savedStates.push(structuredClone(state))
    }
  }
}))
vi.mock('../ClientAnalyticsReporter', () => ({
  ClientAnalyticsReporter: class {
    async send(batch: unknown, anonymous = false) {
      deps.sentBatches.push(batch)
      deps.anonymousFlags.push(anonymous)
      return true
    }
  }
}))
vi.mock('../ClientAnalyticsBridge', () => ({
  registerClientAuthFailureReporter: (reporter: (stage: string, errorCode: string) => void) => {
    deps.authFailureReporter = reporter
    return () => undefined
  }
}))

import { ClientAnalyticsService } from '../ClientAnalyticsService'

describe('ClientAnalyticsService', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    deps.storageState.pending = []
    deps.storageState.activeRun = undefined
    deps.savedStates.length = 0
    deps.sentBatches.length = 0
    deps.anonymousFlags.length = 0
    deps.authFailureReporter = undefined
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports startup environment and upgrade metadata once per run', async () => {
    const service = new ClientAnalyticsService()
    ;(service as unknown as { onReady: () => void }).onReady()
    await vi.waitFor(() => expect(deps.sentBatches).toHaveLength(1))

    const batch = deps.sentBatches[0] as {
      clientInfo: { clientVersion: string; versionCode: number }
      systemInfo: {
        platform: string
        appLanguage: string
        cpuCores: number
        memoryMB: number
        screenResolution: string
      }
      events: [{ eventType: string; properties: Record<string, string | number | boolean> }]
    }
    expect(batch.clientInfo).toEqual({ clientVersion: '1.2.0', versionCode: 2 })
    expect(batch.systemInfo).toMatchObject({
      platform: expect.any(String),
      appLanguage: 'zh-CN',
      cpuCores: expect.any(Number),
      memoryMB: expect.any(Number),
      screenResolution: '1920x1080'
    })
    expect(batch.events[0]).toMatchObject({
      eventType: 'APP_STARTED',
      isReplay: false,
      properties: { fromVersion: '1.1.0', fromVersionCode: 1 }
    })
  })

  it('records foreground time and interaction in the usage summary', async () => {
    const service = new ClientAnalyticsService()
    ;(service as unknown as { onReady: () => void }).onReady()
    await vi.waitFor(() => expect(deps.sentBatches).toHaveLength(1))

    deps.app.emit('browser-window-focus')
    deps.browserWindow.webContents.emit('before-input-event')
    vi.advanceTimersByTime(8_000)
    deps.app.emit('browser-window-blur')
    vi.advanceTimersByTime(2_000)
    await (service as unknown as { onStop: () => Promise<void> }).onStop()

    const batch = deps.sentBatches[1] as {
      events: [{ eventType: string; properties: Record<string, number | boolean> }]
    }
    expect(batch.events[0]).toMatchObject({
      eventType: 'APP_USAGE_SUMMARY',
      properties: { runningDurationSec: 10, foregroundDurationSec: 8, hasInteraction: true }
    })
  })

  it('replays an interrupted run before starting the new run', async () => {
    deps.storageState.activeRun = {
      runId: 'previous-run',
      startedAt: new Date(Date.now() - 30_000).toISOString(),
      foregroundDurationSec: 12,
      hasInteraction: true
    }
    const service = new ClientAnalyticsService()
    ;(service as unknown as { onReady: () => void }).onReady()
    await vi.waitFor(() => expect(deps.sentBatches.length).toBeGreaterThanOrEqual(2))

    const replay = deps.sentBatches[0] as { runId: string; events: [{ eventType: string; isReplay: boolean }] }
    expect(replay.runId).toBe('previous-run')
    expect(replay.events[0]).toMatchObject({ eventType: 'APP_USAGE_SUMMARY', isReplay: true })
    expect(deps.sentBatches[1]).toMatchObject({ events: [{ eventType: 'APP_STARTED', isReplay: false }] })
  })

  it('reports authentication failures as anonymous events with the failure details', async () => {
    const service = new ClientAnalyticsService()
    ;(service as unknown as { onReady: () => void }).onReady()
    await vi.waitFor(() => expect(deps.sentBatches).toHaveLength(1))

    deps.authFailureReporter?.('token', 'REQUEST_FAILED')
    await vi.waitFor(() => expect(deps.sentBatches).toHaveLength(2))

    const batch = deps.sentBatches[1] as {
      events: [{ eventType: string; isReplay: boolean; properties: Record<string, string | number | boolean> }]
    }
    expect(deps.anonymousFlags[1]).toBe(true)
    expect(batch.events[0]).toMatchObject({
      eventType: 'AUTH_PROCESSING_FAILED',
      isReplay: false,
      properties: { loginFailureStage: 'token', errorCode: 'REQUEST_FAILED' }
    })
  })
})
