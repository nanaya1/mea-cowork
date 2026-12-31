import fs from 'node:fs'
import path from 'node:path'

import Database from 'better-sqlite3'

import { registerKnowledgeFunctions } from '../knowledgeFunctions'

/**
 * Transaction-consistent copy of the database into a fresh file via
 * `VACUUM INTO` (run outside any transaction — SQLite rejects it inside one).
 * The copy carries everything including `__drizzle_migrations`, which is what
 * lets the promotion gate later prefix-compare the applied chain.
 *
 * The target must not exist: SQLite would fail anyway, but failing before
 * with the offending path beats its terser error. Runs synchronously on the
 * caller's thread — the restore flow blocks the UI by design.
 */
export function snapshotTo(sqlite: Database.Database, targetPath: string): void {
  if (fs.existsSync(targetPath)) {
    throw new Error(`snapshotTo: target already exists: ${targetPath}`)
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  sqlite.prepare('VACUUM INTO ?').run(targetPath)
}

// The last migration shipped in meacowork-enterprise/v1.0.0 (0035_agent_session_model).
const ENTERPRISE_V1_CURSOR = 1796022915568

/** Save the released profile's WAL-consistent database before the first schema change. */
export function snapshotReleasedEnterpriseDatabase(sqlite: Database.Database, backupRoot: string): string | undefined {
  if (!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'").get()) {
    return
  }
  const cursor = sqlite.prepare('SELECT MAX(created_at) FROM __drizzle_migrations').pluck().get()
  if (cursor !== ENTERPRISE_V1_CURSOR) return

  fs.mkdirSync(backupRoot, { recursive: true, mode: 0o700 })
  const directory = fs.mkdtempSync(path.join(backupRoot, 'pre-upgrade-1.0.0-'))
  const destination = path.join(directory, path.basename(sqlite.name))
  try {
    snapshotTo(sqlite, destination)
    const saved = new Database(destination, { readonly: true, fileMustExist: true })
    try {
      registerKnowledgeFunctions(saved)
      if (
        saved.pragma('quick_check', { simple: true }) !== 'ok' ||
        saved.prepare('SELECT MAX(created_at) FROM __drizzle_migrations').pluck().get() !== cursor
      ) {
        throw new Error('Enterprise pre-upgrade database snapshot failed verification')
      }
    } finally {
      saved.close()
    }
  } catch (error) {
    fs.rmSync(directory, { recursive: true, force: true })
    throw error
  }
  return destination
}
