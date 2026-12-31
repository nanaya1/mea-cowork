import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import { app } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { appStateTable } from '@data/db/schemas/appState'
import { LegacyFileCleanupPolicySeeder } from '@data/db/seeding/seeders/legacyFileCleanupPolicySeeder'
import { SeedRunner } from '@data/db/seeding/SeedRunner'
import { getNormalizedExecutablePath } from '@main/core/preboot/userDataLocation'
import type * as UserDataLocationModule from '@main/core/preboot/userDataLocation'
import { bootConfigService } from '@main/data/bootConfig'

import {
  findLegacyUpgradeProfile,
  inspectLegacyProfile,
  isLegacyPortableDefaultProfile,
  restoreInterruptedPortableTraySetting
} from '../legacyUpgrade'
import { MIGRATION_V2_STATUS, readMigrationV2CompletedAt } from '../migrationStatus'
import { isMigratedFromV1 } from '../v1MigrationOrigin'

vi.mock('@main/data/bootConfig', () => ({ bootConfigService: { get: vi.fn() } }))
vi.mock('@main/core/preboot/userDataLocation', async (importOriginal) => ({
  ...(await importOriginal<typeof UserDataLocationModule>()),
  getNormalizedExecutablePath: vi.fn(() => '/app/cherry')
}))

describe('legacy profile detection', () => {
  const dbh = setupTestDatabase()
  let root: string
  let profile: string
  let configFile: string

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-upgrade-'))
    profile = path.join(root, 'profile')
    configFile = path.join(root, 'legacy-config.json')
    fs.mkdirSync(profile)
    vi.spyOn(application, 'getPath').mockImplementation((key) => (key === 'v1.home_config_file' ? configFile : profile))
    vi.mocked(bootConfigService.get).mockReturnValue(null)
    vi.mocked(getNormalizedExecutablePath).mockReturnValue('/app/cherry')
    Object.defineProperty(app, 'isPackaged', { configurable: true, value: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(root, { recursive: true, force: true })
  })

  async function copyDatabase(value?: unknown) {
    if (value !== undefined) dbh.db.insert(appStateTable).values({ key: MIGRATION_V2_STATUS, value }).run()
    fs.mkdirSync(path.join(profile, 'Data'))
    await dbh.sqlite.backup(path.join(profile, 'Data/cherrystudio.sqlite'))
  }

  it.each([true, undefined])('restores an interrupted tray-on-close preference (%s)', (trayOnClose) => {
    const exe = path.join(root, 'Cherry Studio Portable.exe')
    const config = path.join(profile, 'config.json')
    const backup = config + '.portable-migration.json'
    const lock = exe + '.update-lock'
    fs.writeFileSync(config, JSON.stringify({ tray: true, trayOnClose: false, theme: 'dark' }))
    fs.writeFileSync(backup, JSON.stringify({ configExisted: true, trayOnClose }))
    fs.writeFileSync(lock, '')
    expect(restoreInterruptedPortableTraySetting(exe, profile)).toBe('busy')
    expect(fs.existsSync(backup)).toBe(true)
    expect(JSON.parse(fs.readFileSync(config, 'utf8')).trayOnClose).toBe(false)
    fs.unlinkSync(lock)

    expect(restoreInterruptedPortableTraySetting(exe, profile)).toBe('ready')
    expect(JSON.parse(fs.readFileSync(config, 'utf8'))).toEqual(
      trayOnClose === undefined ? { tray: true, theme: 'dark' } : { tray: true, trayOnClose, theme: 'dark' }
    )
    expect(fs.existsSync(backup)).toBe(false)
    expect(fs.existsSync(lock)).toBe(false)
  })

  it('removes a settings file created only to override close behavior', () => {
    const config = path.join(profile, 'config.json')
    fs.writeFileSync(config, '{"trayOnClose":false}')
    fs.writeFileSync(config + '.portable-migration.json', '{"configExisted":false}')
    expect(restoreInterruptedPortableTraySetting(path.join(root, 'portable.exe'), profile)).toBe('ready')
    expect(fs.existsSync(config)).toBe(false)
  })

  it('leaves a fresh profile empty and does not create a database', () => {
    expect(findLegacyUpgradeProfile()).toBeUndefined()
    expect(fs.readdirSync(profile)).toEqual([])
  })

  it.each(['version.log', 'config.json', 'chromium'])('blocks a legacy %s profile without altering it', (marker) => {
    if (marker === 'chromium') {
      fs.mkdirSync(path.join(profile, 'IndexedDB'))
      fs.mkdirSync(path.join(profile, 'Local Storage'))
    } else {
      fs.writeFileSync(path.join(profile, marker), marker === 'config.json' ? '{"theme":"dark"}' : '1.9.0')
    }
    const before = fs.readdirSync(profile)
    expect(findLegacyUpgradeProfile()).toEqual({ kind: 'legacy', path: profile })
    expect(fs.readdirSync(profile)).toEqual(before)
    expect(fs.existsSync(path.join(profile, 'Data'))).toBe(false)
  })

  it('accepts completed migration despite legacy residue and preserves the marker', async () => {
    const value = { status: 'completed', migratedFromV1: true, completedAt: 1234 }
    await copyDatabase(value)
    fs.writeFileSync(path.join(profile, 'version.log'), '1.9.0')
    const file = path.join(profile, 'Data/cherrystudio.sqlite')
    const before = fs.readFileSync(file)
    expect(findLegacyUpgradeProfile()).toBeUndefined()
    expect(fs.readFileSync(file)).toEqual(before)
    expect(isMigratedFromV1()).toBe(true)
    expect(readMigrationV2CompletedAt(dbh.db)).toBe(1234)
  })

  it('accepts a v2 database created after conversion retirement without a migration marker', async () => {
    new SeedRunner(dbh.db).runAll([new LegacyFileCleanupPolicySeeder()])
    await copyDatabase()
    fs.writeFileSync(path.join(profile, 'version.log'), '2.2.0')
    expect(findLegacyUpgradeProfile()).toBeUndefined()
    expect(isMigratedFromV1()).toBe(false)
  })

  it('blocks a converter crash after schema creation but before the first status record', async () => {
    await copyDatabase()
    fs.writeFileSync(path.join(profile, 'version.log'), '1.9.12')
    expect(findLegacyUpgradeProfile()).toEqual({ kind: 'legacy', path: profile })
    expect(dbh.db.select().from(appStateTable).all()).toEqual([])
  })

  it.each(['failed', 'in_progress'])('blocks %s conversion without changing persisted data', async (status) => {
    await copyDatabase({ status })
    const file = path.join(profile, 'Data/cherrystudio.sqlite')
    const before = fs.readFileSync(file)
    expect(findLegacyUpgradeProfile()).toEqual({ kind: 'legacy', path: profile })
    expect(fs.readFileSync(file)).toEqual(before)
    expect(isMigratedFromV1()).toBe(false)
  })

  it('does not mistake an empty SQLite file for migrated data', () => {
    fs.mkdirSync(path.join(profile, 'Data'))
    fs.writeFileSync(path.join(profile, 'Data/cherrystudio.sqlite'), '')
    fs.writeFileSync(path.join(profile, 'version.log'), '1.9.0')
    expect(inspectLegacyProfile(profile)).toBe('legacy')
  })

  it('fails closed on a corrupt database', () => {
    fs.mkdirSync(path.join(profile, 'Data'))
    fs.writeFileSync(path.join(profile, 'Data/cherrystudio.sqlite'), 'corrupt database')
    expect(() => findLegacyUpgradeProfile()).toThrow()
  })

  it('fails closed on malformed migration status', async () => {
    await copyDatabase({ status: 'unknown' })
    expect(() => findLegacyUpgradeProfile()).toThrow()
  })

  it.each(['string', 'exact', 'other-executable'])(
    'finds a custom legacy directory from %s config without redirecting it',
    (shape) => {
      const custom = path.join(root, 'custom')
      fs.mkdirSync(custom)
      fs.writeFileSync(path.join(custom, 'version.log'), '1.9.0')
      fs.writeFileSync(
        configFile,
        JSON.stringify({
          appDataPath:
            shape === 'string'
              ? custom
              : [{ executablePath: shape === 'exact' ? '/app/cherry' : '/old/cherry', dataPath: custom }]
        })
      )
      expect(findLegacyUpgradeProfile()).toEqual({ kind: 'legacy', path: custom })
      expect(fs.readdirSync(profile)).toEqual([])
      expect(fs.readdirSync(custom)).toEqual(['version.log'])
    }
  )

  it.each(['completed', 'seeded'])(
    'recovers an established %s custom profile without modifying its database',
    async (state) => {
      if (state === 'seeded') new SeedRunner(dbh.db).runAll([new LegacyFileCleanupPolicySeeder()])
      await copyDatabase(state === 'completed' ? { status: 'completed', migratedFromV1: true } : undefined)
      const custom = path.join(root, 'custom')
      fs.renameSync(profile, custom)
      fs.mkdirSync(profile)
      fs.writeFileSync(configFile, JSON.stringify({ appDataPath: custom }))
      const file = path.join(custom, 'Data/cherrystudio.sqlite')
      const before = fs.readFileSync(file)
      expect(findLegacyUpgradeProfile()).toEqual({ kind: 'recover', path: custom })
      expect(fs.readFileSync(file)).toEqual(before)
      expect(fs.readdirSync(profile)).toEqual([])
    }
  )

  it('prefers the new portable mapping even when the legacy key appears first', () => {
    const data = path.join(root, 'data')
    const entries = [{ executablePath: path.join(root, 'cherry-studio-portable.exe'), dataPath: profile }]
    fs.writeFileSync(configFile, JSON.stringify({ appDataPath: entries }))
    expect(isLegacyPortableDefaultProfile(data, root)).toBe(false)
    entries.push({ executablePath: path.join(root, 'meacowork-portable.exe'), dataPath: data })
    fs.writeFileSync(configFile, JSON.stringify({ appDataPath: entries }))
    expect(isLegacyPortableDefaultProfile(data, root)).toBe(true)
  })

  it.each([
    ['/app/cherry', false],
    ['/other/cherry-studio-portable.exe', false],
    ['/other/meacowork-portable.exe', false],
    ['/portable/meacowork-portable.exe', true],
    ['/portable/cherry-studio-portable.exe', true]
  ] as const)('checks portable profile ownership for %s', (executablePath, matches) => {
    vi.mocked(getNormalizedExecutablePath).mockReturnValue('/portable/meacowork-portable.exe')
    const custom = path.join(root, '自定义 data')
    fs.mkdirSync(custom)
    fs.writeFileSync(path.join(custom, 'version.log'), '1.9.12')
    fs.writeFileSync(configFile, JSON.stringify({ appDataPath: [{ executablePath, dataPath: custom }] }))
    expect(findLegacyUpgradeProfile()).toEqual(matches ? { kind: 'legacy', path: custom } : undefined)
    expect(fs.readdirSync(profile)).toEqual([])
    expect(fs.readdirSync(custom)).toEqual(['version.log'])
  })

  it('does not fall back to a fresh profile when the configured path is unavailable', () => {
    vi.mocked(bootConfigService.get).mockReturnValue({ '/app/cherry': path.join(root, 'missing') })
    expect(() => findLegacyUpgradeProfile()).toThrow('Data directory unavailable')
  })

  it('does not fall back when a legacy custom path is unavailable', () => {
    fs.writeFileSync(configFile, JSON.stringify({ appDataPath: path.join(root, 'missing') }))
    expect(() => findLegacyUpgradeProfile()).toThrow('Data directory unavailable')
    expect(fs.readdirSync(profile)).toEqual([])
  })

  it('does not inspect production legacy config during a development launch', () => {
    Object.defineProperty(app, 'isPackaged', { configurable: true, value: false })
    fs.writeFileSync(configFile, 'invalid json')
    expect(findLegacyUpgradeProfile()).toBeUndefined()
  })
})
