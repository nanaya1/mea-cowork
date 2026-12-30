import { afterEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
const profile: { kind: 'guest' | 'account' } = { kind: 'guest' }

vi.mock('@main/enterprise/personalAccountOAuth', () => ({
  personalAccountEndpoint: vi.fn(() => 'https://cowork.example')
}))
vi.mock('@main/core/preboot/userDataLocation', () => ({
  getPersonalDataRoot: vi.fn(() => '/mock/userData')
}))
vi.mock('@main/core/preboot/personalProfileSelection', () => ({
  readPersonalProfileSelection: vi.fn(() => profile)
}))
vi.mock('@main/enterprise/personalAccountRuntime', () => ({
  requirePersonalResourceSession: vi.fn(() => ({ request }))
}))

import { ClientAnalyticsReporter } from '../ClientAnalyticsReporter'
import type { ClientEventBatch } from '../types'

const batch: ClientEventBatch = {
  schemaVersion: 1 as const,
  mode: 'EVENTS' as const,
  installationId: 'installation-1',
  runId: 'run-1',
  events: [
    {
      eventId: 'event-1',
      eventType: 'APP_STARTED' as const,
      eventTime: '2026-01-01T00:00:00.000Z',
      isReplay: false,
      properties: {}
    }
  ]
}

describe('ClientAnalyticsReporter', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    request.mockReset()
  })

  it('sends anonymous events without an Authorization request', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 202 }))

    await expect(new ClientAnalyticsReporter().send(batch, true)).resolves.toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://cowork.example/api/v1/client/event/report',
      expect.objectContaining({ method: 'POST' })
    )
    expect(request).not.toHaveBeenCalled()
  })

  it('uses the personal OAuth session for authenticated events', async () => {
    profile.kind = 'account'
    request.mockResolvedValue(new Response(null, { status: 202 }))

    await expect(new ClientAnalyticsReporter().send(batch)).resolves.toBe(true)
    expect(request).toHaveBeenCalledWith('/api/v1/client/event/report', expect.any(AbortSignal), batch)
  })
})
