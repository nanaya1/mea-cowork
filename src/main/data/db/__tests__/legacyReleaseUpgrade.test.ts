import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { resolveMigrationsPath } from '@test-helpers/db/internal/migrationsPath'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { applyMigrations } from '@data/db/applyMigrations'
import type { DbType } from '@data/db/types'

function baselineMigrationsFolder(into: string, beforeTag: string): string {
  const source = resolveMigrationsPath()
  const journal = JSON.parse(readFileSync(join(source, 'meta', '_journal.json'), 'utf8')) as {
    entries: Array<{ idx: number; tag: string }>
  }
  const targetIndex = journal.entries.findIndex((entry) => entry.tag === beforeTag)
  if (targetIndex < 0) throw new Error(`Migration not found: ${beforeTag}`)
  const kept = journal.entries.slice(0, targetIndex)
  mkdirSync(join(into, 'meta'), { recursive: true })
  writeFileSync(join(into, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: kept }))
  for (const entry of kept) copyFileSync(join(source, `${entry.tag}.sql`), join(into, `${entry.tag}.sql`))
  return into
}

describe('legacy released database upgrades', () => {
  const tempDirs: string[] = []
  const databases: Database.Database[] = []

  afterEach(() => {
    for (const database of databases.splice(0)) database.close()
    for (const directory of tempDirs.splice(0)) rmSync(directory, { recursive: true, force: true })
  })

  it('upgrades a populated 2.1.4 database and preserves paired devices', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'cs-upgrade-214-'))
    tempDirs.push(tempDir)
    const database = new Database(join(tempDir, 'data.db'))
    databases.push(database)
    const db = drizzle({ client: database, casing: 'snake_case' }) as DbType

    applyMigrations(db, baselineMigrationsFolder(join(tempDir, 'baseline'), '0032_upstream_v2_1_4_schema'))
    database
      .prepare(
        `INSERT INTO api_gateway_paired_device (id, name, platform, token_hash, created_at, updated_at)
         VALUES ('legacy-phone', 'Legacy phone', 'ios', 'hash', 1000, 2000)`
      )
      .run()

    applyMigrations(db, resolveMigrationsPath())
    applyMigrations(db, resolveMigrationsPath())

    expect(
      database.prepare('SELECT name, platform FROM api_gateway_paired_device WHERE id = ?').get('legacy-phone')
    ).toEqual({
      name: 'Legacy phone',
      platform: 'ios'
    })
    expect(database.pragma('foreign_key_check')).toEqual([])
    expect(database.pragma('integrity_check', { simple: true })).toBe('ok')
  })

  it('upgrades a populated 2.2.3 database and installs remote knowledge repair idempotently', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'cs-upgrade-223-'))
    tempDirs.push(tempDir)
    const database = new Database(join(tempDir, 'data.db'))
    databases.push(database)
    const db = drizzle({ client: database, casing: 'snake_case' }) as DbType

    applyMigrations(db, baselineMigrationsFolder(join(tempDir, 'baseline'), '0034_upstream_v2_2_3'))
    database
      .prepare(
        `INSERT INTO agent_global_skill
         (id, name, folder_name, source, content_hash, is_enabled, created_at, updated_at)
         VALUES ('legacy-skill', 'Legacy skill', 'legacy-skill', 'local', 'hash', 1, 1000, 2000)`
      )
      .run()

    applyMigrations(db, resolveMigrationsPath())
    applyMigrations(db, resolveMigrationsPath())

    expect(
      database.prepare('SELECT name, is_enabled FROM agent_global_skill WHERE id = ?').get('legacy-skill')
    ).toEqual({
      name: 'Legacy skill',
      is_enabled: 1
    })
    for (const table of [
      'agent_remote_knowledge_base',
      'assistant_remote_knowledge_base',
      'remote_knowledge_service'
    ]) {
      expect(database.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table)).toEqual({
        name: table
      })
    }
    expect(database.pragma('foreign_key_check')).toEqual([])
    expect(database.pragma('integrity_check', { simple: true })).toBe('ok')
  })
})
