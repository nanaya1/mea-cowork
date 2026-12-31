import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { link, rm } from 'node:fs/promises'
import path from 'node:path'

import Database from 'better-sqlite3'

import { LEGACY_DATABASE_FILENAME } from '../paths/databaseNames'

// Only called for a selected account, never the pre-login import source.
export async function prepareAccountDatabase(destination: string): Promise<void> {
  const source = path.join(path.dirname(destination), LEGACY_DATABASE_FILENAME)
  if (existsSync(destination) || !existsSync(source)) return

  const temporary = `${destination}-import-${randomUUID()}`
  const database = new Database(source, { readonly: true, fileMustExist: true })
  try {
    await database.backup(temporary)
    // Publish the complete snapshot without replacing an existing account.
    await link(temporary, destination)
  } finally {
    database.close()
    await rm(temporary, { force: true })
  }
}
