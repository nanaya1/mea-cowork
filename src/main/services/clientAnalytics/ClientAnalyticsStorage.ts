import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { app } from 'electron'

import type { ClientEventBatch, PersistedAnalyticsState } from './types'

const STATE_FILE = 'client-analytics-state.json'

export class ClientAnalyticsStorage {
  private readonly file: string

  constructor(file = join(app.getPath('userData'), STATE_FILE)) {
    this.file = file
  }

  load(): PersistedAnalyticsState {
    try {
      const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<PersistedAnalyticsState>
      if (typeof parsed.installationId !== 'string' || !Array.isArray(parsed.pending)) throw new Error('invalid state')
      return {
        installationId: parsed.installationId,
        lastVersion: typeof parsed.lastVersion === 'string' ? parsed.lastVersion : undefined,
        lastVersionCode: typeof parsed.lastVersionCode === 'number' ? parsed.lastVersionCode : undefined,
        pending: parsed.pending as ClientEventBatch[],
        activeRun: parsed.activeRun
      }
    } catch {
      return { installationId: randomUUID(), pending: [] }
    }
  }

  save(state: PersistedAnalyticsState): void {
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(`${this.file}.tmp`, JSON.stringify(state), 'utf8')
    renameSync(`${this.file}.tmp`, this.file)
  }
}
