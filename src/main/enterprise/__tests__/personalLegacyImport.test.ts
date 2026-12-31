import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import { describe, expect, it, vi } from 'vitest'

import { agentTable } from '@data/db/schemas/agent'
import { prepareAccountDatabase } from '@main/core/preboot/accountDatabase'
import { resolvePersonalProfileLocation } from '@main/core/preboot/personalProfileLocation'

import {
  canImportPersonalLegacyData,
  PersonalLegacyDestinationBusyError,
  stagePersonalLegacyData
} from '../personalLegacyImport'

vi.mock(import('node:fs/promises'), async (importOriginal) => {
  const original = await importOriginal()
  return { ...original, rename: vi.fn(original.rename) }
})

describe('local legacy import', () => {
  const database = setupTestDatabase()

  it('converts a signed-in account once without overwriting its current database', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'mea-account-'))
    try {
      const old = path.join(root, 'cherrystudio.sqlite')
      const current = path.join(root, 'meacowork.sqlite')
      await prepareAccountDatabase(current)
      await expect(readFile(current)).rejects.toMatchObject({ code: 'ENOENT' })
      await database.sqlite.backup(old)
      await prepareAccountDatabase(current)
      expect((await readFile(current)).subarray(0, 15).toString()).toBe('SQLite format 3')
      await writeFile(current, 'keep current')
      await prepareAccountDatabase(current)
      expect(await readFile(current, 'utf8')).toBe('keep current')
      await expect(readFile(old)).resolves.toBeDefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('keeps seeded accounts eligible and claims the source only on successful import', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'mea-legacy-import-'))
    try {
      const a = { kind: 'account', serverInstanceId: 'fixture', userId: '7' } as const
      const b = { kind: 'account', serverInstanceId: 'fixture', userId: '8' } as const
      const target = resolvePersonalProfileLocation(root, a)
      await mkdir(path.join(root, 'Data'), { recursive: true })
      await mkdir(path.join(target, 'Data'), { recursive: true })
      await writeFile(path.join(root, 'Data', 'legacy.txt'), 'original content')
      await database.sqlite.backup(path.join(root, 'Data', 'cherrystudio.sqlite'))

      database.db
        .insert(agentTable)
        .values({
          type: 'claude-code',
          name: 'Built-in',
          instructions: '',
          configuration: { builtin_role: 'assistant' },
          orderKey: 'a0'
        })
        .run()
      await database.sqlite.backup(path.join(target, 'Data', 'cherrystudio.sqlite'))

      expect(canImportPersonalLegacyData(root, a)).toBe(true)
      await writeFile(path.join(target, 'Data', 'account.txt'), 'existing account content')
      const locked = Object.assign(new Error('Directory is in use'), { code: 'EPERM' })
      vi.mocked(rename).mockRejectedValueOnce(locked)
      await expect(stagePersonalLegacyData(root, a)).rejects.toBeInstanceOf(PersonalLegacyDestinationBusyError)
      await expect(readFile(path.join(target, 'Data', 'account.txt'), 'utf8')).resolves.toBe('existing account content')
      expect(canImportPersonalLegacyData(root, a)).toBe(true)

      const interrupted = await stagePersonalLegacyData(root, a)
      await interrupted.rollback()
      expect(canImportPersonalLegacyData(root, a)).toBe(true)

      const migration = await stagePersonalLegacyData(root, a)
      await migration.finish()
      await expect(readFile(path.join(target, 'Data', 'meacowork.sqlite'))).resolves.toBeDefined()
      await expect(readFile(path.join(target, 'Data', 'cherrystudio.sqlite'))).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(readFile(path.join(root, 'Data', 'cherrystudio.sqlite'))).resolves.toBeDefined()
      await expect(readFile(path.join(target, 'Data', 'legacy.txt'), 'utf8')).resolves.toBe('original content')
      await expect(readFile(path.join(root, 'Data', 'legacy.txt'), 'utf8')).resolves.toBe('original content')
      expect(canImportPersonalLegacyData(root, b)).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
