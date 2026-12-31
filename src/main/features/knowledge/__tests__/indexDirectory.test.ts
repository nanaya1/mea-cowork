import fs from 'node:fs'
import type * as FsModule from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getKnowledgeVectorStoreFilePathSync as resolveIndex } from '../pathStorage'
import { openBetterSqlite3IndexDriver } from '../pipeline/vectorstore/indexStore/BetterSqlite3Driver'
import { createKnowledgeIndexStoreAtPath } from '../pipeline/vectorstore/indexStore/createIndexStore'

let root: string
let legacy: string
let current: string
const baseId = 'base'
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof FsModule>()
  return { ...actual, default: { ...actual, renameSync: vi.fn(actual.renameSync) } }
})
vi.mock('@application', () => ({ application: { getPath: () => root } }))

describe('knowledge index directory migration', () => {
  beforeEach(() => {
    root = fs.mkdtempSync(join(tmpdir(), 'mea-index-'))
    legacy = join(root, baseId, '.cherry')
    current = join(root, baseId, '.meacowork')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('creates new indexes only under .meacowork', () => {
    createKnowledgeIndexStoreAtPath(resolveIndex(baseId, 'open'), { baseId }).close()
    expect(fs.existsSync(join(current, 'index.sqlite'))).toBe(true)
    expect(fs.existsSync(legacy)).toBe(false)
  })

  it('leaves probes read-only and reopens the existing SQLite records after a single rename', () => {
    const file = join(legacy, 'index.sqlite')
    createKnowledgeIndexStoreAtPath(file, { baseId }).close()
    const driver = openBetterSqlite3IndexDriver(file)
    try {
      driver.execute(
        "INSERT INTO material (material_id, relative_path, created_at, updated_at) VALUES ('m', 'doc.md', 1, 1)"
      )
    } finally {
      driver.close()
    }
    expect(resolveIndex(baseId)).toBe(file)
    expect(fs.existsSync(current)).toBe(false)
    const store = createKnowledgeIndexStoreAtPath(resolveIndex(baseId, 'open'), { baseId })
    try {
      expect(store.hasAnyMaterial()).toBe(true)
    } finally {
      store.close()
    }
    expect(resolveIndex(baseId, 'open')).toBe(join(current, 'index.sqlite'))
    expect(fs.existsSync(legacy)).toBe(false)
  })

  it('moves SQLite sidecars together and leaves raw files untouched', () => {
    fs.mkdirSync(legacy, { recursive: true })
    const raw = join(root, baseId, 'raw')
    fs.mkdirSync(raw)
    fs.writeFileSync(join(raw, 'doc.md'), 'original')
    const files = ['index.sqlite', 'index.sqlite-wal', 'index.sqlite-shm']
    for (const name of files) fs.writeFileSync(join(legacy, name), name)
    resolveIndex(baseId, 'open')
    for (const name of files) expect(fs.readFileSync(join(current, name), 'utf8')).toBe(name)
    expect(fs.readFileSync(join(raw, 'doc.md'), 'utf8')).toBe('original')
  })

  it('falls back to the original index if a rename fails and retries on a later open', () => {
    fs.mkdirSync(legacy, { recursive: true })
    const file = join(legacy, 'index.sqlite')
    fs.writeFileSync(file, 'existing')
    vi.mocked(fs.renameSync).mockImplementationOnce(() => {
      throw new Error('locked')
    })
    expect(resolveIndex(baseId, 'open')).toBe(file)
    expect(fs.existsSync(current)).toBe(false)
    expect(resolveIndex(baseId, 'open')).toBe(join(current, 'index.sqlite'))
  })

  it('never replaces either directory and refuses ambiguous indexes', () => {
    fs.mkdirSync(legacy, { recursive: true })
    fs.mkdirSync(current)
    const a = join(legacy, 'index.sqlite')
    const b = join(current, 'index.sqlite')
    fs.writeFileSync(a, 'old')
    expect(resolveIndex(baseId, 'open')).toBe(a)
    fs.writeFileSync(b, 'new')
    expect(() => resolveIndex(baseId, 'open')).toThrow('Conflicting knowledge indexes')
    expect(fs.readFileSync(a, 'utf8')).toBe('old')
    expect(fs.readFileSync(b, 'utf8')).toBe('new')
  })

  it('refuses a linked legacy directory', () => {
    fs.mkdirSync(join(root, baseId))
    fs.symlinkSync(root, legacy, 'junction')
    expect(() => resolveIndex(baseId, 'open')).toThrow('Invalid knowledge index directory')
    expect(fs.existsSync(current)).toBe(false)
  })
})
