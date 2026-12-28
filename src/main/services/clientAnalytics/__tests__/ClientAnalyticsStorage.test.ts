import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { ClientAnalyticsStorage } from '../ClientAnalyticsStorage'
import type { PersistedAnalyticsState } from '../types'

vi.mock('electron', () => ({ app: { getPath: vi.fn(() => '/mock/userData') } }))

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function createStorage() {
  const root = mkdtempSync(join(tmpdir(), 'client-analytics-'))
  roots.push(root)
  return { root, storage: new ClientAnalyticsStorage(join(root, 'state.json')) }
}

describe('ClientAnalyticsStorage', () => {
  it('creates a stable installation identity for a new state file', () => {
    const { storage } = createStorage()
    const first = storage.load()
    storage.save(first)
    const second = storage.load()

    expect(first.installationId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(second.installationId).toBe(first.installationId)
    expect(second.pending).toEqual([])
  })

  it('round-trips pending batches and active run state atomically', () => {
    const { root, storage } = createStorage()
    const state: PersistedAnalyticsState = {
      installationId: 'installation-1',
      lastVersion: '1.0.0',
      lastVersionCode: 1,
      pending: [
        {
          schemaVersion: 1 as const,
          mode: 'EVENTS' as const,
          installationId: 'installation-1',
          runId: 'run-1',
          events: [
            {
              eventId: 'event-1',
              eventType: 'APP_USAGE_SUMMARY' as const,
              eventTime: '2026-01-01T00:00:00.000Z',
              isReplay: false,
              properties: { runningDurationSec: 10, foregroundDurationSec: 5, hasInteraction: true }
            }
          ]
        }
      ],
      activeRun: {
        runId: 'run-1',
        startedAt: '2026-01-01T00:00:00.000Z',
        foregroundDurationSec: 5,
        hasInteraction: true
      }
    }

    storage.save(state)
    expect(existsSync(join(root, 'state.json.tmp'))).toBe(false)
    expect(storage.load()).toEqual(state)
  })
})
