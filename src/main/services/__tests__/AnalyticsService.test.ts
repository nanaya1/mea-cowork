import { afterEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle'

import { AnalyticsService } from '../AnalyticsService'

const clients = vi.hoisted(() => ({ analytics: vi.fn(), posthog: vi.fn() }))
vi.mock('@cherrystudio/analytics-client', () => ({ AnalyticsClient: clients.analytics }))
vi.mock('posthog-node', () => ({ PostHog: clients.posthog }))

afterEach(() => {
  BaseService.resetInstances()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('AnalyticsService compatibility', () => {
  it('cannot activate telemetry even with a configured project key', async () => {
    vi.stubEnv('MAIN_VITE_POSTHOG_KEY', 'phc_test')
    const service = new AnalyticsService()
    await service._doInit()
    await expect(service._doActivate()).resolves.toBe(false)
    expect(service.isActivated).toBe(false)
    expect(clients.analytics).not.toHaveBeenCalled()
    expect(clients.posthog).not.toHaveBeenCalled()
  })

  it('accepts existing tracking calls without creating clients or sending requests', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const service = new AnalyticsService()
    await service._doInit()
    service.trackTokenUsage({ provider: 'test', model: 'test', input_tokens: 1, output_tokens: 1 })
    service.trackEvent('test', { count: 1 }, { distinctId: 'test', processPersonProfile: true })
    await expect(service.trackAppUpdate()).resolves.toBeUndefined()
    expect(clients.analytics).not.toHaveBeenCalled()
    expect(clients.posthog).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})
