import { afterEach, describe, expect, it, vi } from 'vitest'

import { ipcApi } from '@renderer/ipc'

const mocks = vi.hoisted(() => ({
  getLanguageCode: vi.fn(async () => 'en-US'),
  loggerError: vi.fn()
}))

vi.mock('@logger', () => ({
  loggerService: {
    withContext: () => ({
      debug: vi.fn(),
      error: mocks.loggerError,
      warn: vi.fn()
    })
  }
}))

vi.mock('@renderer/i18n/resolver', () => ({
  getLanguageCode: mocks.getLanguageCode
}))

vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    on: vi.fn(),
    request: vi.fn()
  }
}))

import { oauthWithXuelang, providerBills, providerCharge, provisionOAuthApiKeys } from '../oauth'

describe('provider websites', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it.each([
    ['aihubmix', providerCharge, 'https://console.inferera.com/topup?lang=en-US'],
    ['aihubmix', providerBills, 'https://console.inferera.com/statistics?lang=en-US'],
    ['ppio', providerCharge, 'https://ppio.com/user/register?redirect=/billing'],
    ['ppio', providerBills, 'https://ppio.com/user/register?redirect=/billing/billing-details']
  ] as const)('opens %s billing without referral parameters (%s)', async (provider, open, url) => {
    await open(provider)
    expect(ipcApi.request).toHaveBeenCalledWith('system.shell.open_external_website', url)
  })

  it('starts Xuelang through the deep-link runtime and opens authorization externally', async () => {
    vi.mocked(ipcApi.request).mockImplementation((route: string) => {
      if (route === 'oauth.start_deep_link_flow') {
        return Promise.resolve({
          authUrl: 'https://api.xuelanglm.com/oauth2/auth?state=xuelang-state',
          state: 'xuelang-state'
        }) as never
      }
      return Promise.resolve(undefined) as never
    })
    vi.mocked(ipcApi.on).mockImplementation((_event, listener) => {
      queueMicrotask(() => listener({ state: 'xuelang-state', requestId: 'test-request', apiKeys: 'managed-key' }))
      return vi.fn()
    })
    const setKey = vi.fn()

    await expect(
      oauthWithXuelang(setKey, {
        oauthServer: 'https://api.xuelanglm.com',
        providerId: 'xuelang',
        requestId: 'test-request'
      })
    ).resolves.toBe('managed-key')

    expect(ipcApi.request).toHaveBeenCalledWith('oauth.start_deep_link_flow', {
      providerId: 'xuelang',
      oauthServer: 'https://api.xuelanglm.com',
      apiHost: undefined,
      requestId: 'test-request'
    })
    expect(ipcApi.request).toHaveBeenCalledWith(
      'system.shell.open_external_website',
      'https://api.xuelanglm.com/oauth2/auth?state=xuelang-state'
    )
    expect(setKey).toHaveBeenCalledWith('managed-key')
  })

  it('preserves Xuelang deep-link error codes for renderer i18n mapping', async () => {
    vi.mocked(ipcApi.request).mockImplementation((route: string) => {
      if (route === 'oauth.start_deep_link_flow') {
        return Promise.resolve({ authUrl: 'https://api.xuelanglm.com/oauth2/auth', state: 'state' }) as never
      }
      return Promise.resolve(undefined) as never
    })
    vi.mocked(ipcApi.on).mockImplementation((_event, listener) => {
      queueMicrotask(() =>
        listener({
          state: 'state',
          requestId: 'test-request',
          error: 'subscription missing',
          code: 'NO_ACTIVE_SUBSCRIPTION'
        })
      )
      return vi.fn()
    })

    await expect(
      oauthWithXuelang(vi.fn(), {
        oauthServer: 'https://api.xuelanglm.com',
        providerId: 'xuelang',
        requestId: 'test-request'
      })
    ).rejects.toMatchObject({ message: 'subscription missing', code: 'NO_ACTIVE_SUBSCRIPTION' })
  })

  it.each(['start', 'browser', 'save'])('expires the entire Xuelang attempt while %s is blocked', async (phase) => {
    vi.useFakeTimers()
    let deliver!: (result: any) => void
    const setKey = vi.fn(() => (phase === 'save' ? new Promise<void>(() => {}) : undefined))
    vi.mocked(ipcApi.on).mockImplementation((_event, listener) => {
      deliver = listener
      return vi.fn()
    })
    vi.mocked(ipcApi.request).mockImplementation((route: string) => {
      if (route === 'oauth.start_deep_link_flow') {
        return (
          phase === 'start'
            ? new Promise(() => {})
            : Promise.resolve({ authUrl: 'https://api.xuelanglm.com/oauth2/auth', state: 'state' })
        ) as never
      }
      if (route === 'system.shell.open_external_website' && phase === 'browser') return new Promise(() => {}) as never
      return Promise.resolve(undefined) as never
    })
    const outcome = oauthWithXuelang(setKey, {
      oauthServer: 'https://api.xuelanglm.com',
      providerId: 'xuelang',
      requestId: 'attempt'
    }).catch((error) => error)
    await vi.advanceTimersByTimeAsync(0)
    if (phase === 'save') deliver({ state: 'state', requestId: 'attempt', apiKeys: 'key' })
    await vi.advanceTimersByTimeAsync(600_000)
    let result: unknown
    void outcome.then((value) => {
      result = value
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(result).toMatchObject({ message: 'OAuth flow timed out' })
    expect(ipcApi.request).toHaveBeenCalledWith('oauth.cancel_sign_in', { providerId: 'xuelang', requestId: 'attempt' })
    vi.useRealTimers()
  })

  it('ignores a result belonging to another Xuelang request even when state matches', async () => {
    vi.mocked(ipcApi.request).mockImplementation(
      (route: string) =>
        Promise.resolve(
          route === 'oauth.start_deep_link_flow'
            ? { authUrl: 'https://api.xuelanglm.com/oauth2/auth', state: 'state' }
            : undefined
        ) as never
    )
    let deliver!: (result: any) => void
    vi.mocked(ipcApi.on).mockImplementation((_event, listener) => {
      deliver = listener
      return vi.fn()
    })
    const setKey = vi.fn()
    const login = oauthWithXuelang(setKey, {
      oauthServer: 'https://api.xuelanglm.com',
      providerId: 'xuelang',
      requestId: 'current'
    })
    await Promise.resolve()
    deliver({ state: 'state', requestId: 'old', apiKeys: 'wrong-key' })
    await Promise.resolve()
    expect(setKey).not.toHaveBeenCalled()
    deliver({ state: 'state', requestId: 'current', apiKeys: 'right-key' })
    await expect(login).resolves.toBe('right-key')
  })

  it('cancels a blocked start immediately and ignores its late authorization URL', async () => {
    let release!: (flow: { authUrl: string; state: string }) => void
    vi.mocked(ipcApi.request).mockImplementation((route: string) => {
      if (route === 'oauth.start_deep_link_flow')
        return new Promise((resolve) => {
          release = resolve
        }) as never
      return Promise.resolve(undefined) as never
    })
    const controller = new AbortController()
    const setKey = vi.fn()
    const login = oauthWithXuelang(setKey, {
      oauthServer: 'https://api.xuelanglm.com',
      providerId: 'xuelang',
      requestId: 'cancelled',
      signal: controller.signal
    })
    const outcome = expect(login).rejects.toMatchObject({ code: 'OAUTH_SIGN_IN_CANCELLED' })
    controller.abort()
    await outcome
    release({ authUrl: 'https://api.xuelanglm.com/oauth2/auth', state: 'late' })
    await Promise.resolve()
    expect(ipcApi.request).not.toHaveBeenCalledWith('system.shell.open_external_website', expect.anything())
    expect(setKey).not.toHaveBeenCalled()
  })

  it('provisions API keys for the selected gateway provider', async () => {
    vi.mocked(ipcApi.request).mockResolvedValueOnce('managed-key')

    await expect(provisionOAuthApiKeys('xuelang')).resolves.toBe('managed-key')
    expect(ipcApi.request).toHaveBeenCalledWith('oauth.provision_api_keys', { providerId: 'xuelang' })
  })

  it.each([
    ['aionly', providerCharge, 'https://maas.aiionly.com/recharge'],
    ['aionly', providerBills, 'https://maas.aiionly.com/billManagement'],
    ['tokendance', providerCharge, 'https://tokendance.space/credits'],
    ['tokendance', providerBills, 'https://tokendance.space/activity/requests'],
    ['silicon', providerCharge, 'https://cloud.siliconflow.cn/expensebill'],
    ['silicon', providerBills, 'https://cloud.siliconflow.cn/bills']
  ] as const)(
    'opens %s page %s externally instead of losing the existing browser session',
    async (provider, open, url) => {
      await open(provider)
      expect(ipcApi.request).toHaveBeenCalledWith('system.shell.open_external_website', url)
    }
  )
})
