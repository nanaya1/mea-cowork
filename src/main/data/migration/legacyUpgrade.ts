import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import Database from 'better-sqlite3'
import { app } from 'electron'
import * as z from 'zod'

import { application } from '@application'
import { SEED_KEY_PREFIX } from '@data/db/seeding/SeedRunner'
import { getLegacyProfilePaths } from '@main/core/paths/legacyProfilePaths'
import { isPortableExecutable, legacyExecutableKey, PORTABLE_KEY } from '@main/core/preboot/executableKeys'
import { getNormalizedExecutablePath, isUsableDataDir } from '@main/core/preboot/userDataLocation'
import { bootConfigService } from '@main/data/bootConfig'

import { MIGRATION_V2_STATUS, migrationStatusSchema } from './migrationStatus'

function statIfPresent(file: string) {
  try {
    return fs.statSync(file)
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    throw error
  }
}

/** Read-only: classification must never initialize or migrate the user's database. */
export function inspectLegacyProfile(
  userData: string,
  database = getLegacyProfilePaths(userData).database
): 'fresh' | 'ready' | 'legacy' {
  const paths = getLegacyProfilePaths(userData)
  if (statIfPresent(database)?.size) {
    const db = new Database(database, { readonly: true, fileMustExist: true })
    try {
      const value = db.prepare('SELECT value FROM app_state WHERE key = ?').pluck().get(MIGRATION_V2_STATUS)
      if (value !== undefined) {
        const status = migrationStatusSchema.parse(JSON.parse(z.string().parse(value)))
        return status.status === 'completed' ? 'ready' : 'legacy'
      }
      // The retired converter created schemas before recording progress, but never ran seeders.
      const seeded = db.prepare('SELECT key FROM app_state WHERE key LIKE ? LIMIT 1').get(`${SEED_KEY_PREFIX}%`)
      if (seeded) return 'ready'
    } finally {
      db.close()
    }
  }
  if (statIfPresent(paths.version)) return 'legacy'
  if (statIfPresent(paths.indexedDb) && statIfPresent(paths.localStorage)) return 'legacy'
  if (statIfPresent(paths.config)) {
    const config = z.record(z.string(), z.unknown()).parse(JSON.parse(fs.readFileSync(paths.config, 'utf8')))
    if (Object.keys(config).length) return 'legacy'
  }
  return 'fresh'
}

const legacyConfigSchema = z.object({
  appDataPath: z
    .union([z.string().min(1), z.array(z.object({ executablePath: z.string(), dataPath: z.string().min(1) }))])
    .optional()
})

function sameLocation(a: string, b: string) {
  const normalize = (value: string) =>
    process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value)
  return normalize(a) === normalize(b)
}

const portableTrayBackupSchema = z.object({ configExisted: z.boolean(), trayOnClose: z.unknown().optional() })
const legacySettingsSchema = z.record(z.string(), z.unknown())

/** The original launcher can recover its legacy close setting after an interrupted portable handoff. */
export function restoreInterruptedPortableTraySetting(executable: string, profile: string): 'busy' | 'ready' {
  const config = getLegacyProfilePaths(profile).config
  const backup = config + '.portable-migration.json'
  try {
    if (statIfPresent(executable + '.update-lock')) return 'busy'
  } catch (error) {
    if (['EACCES', 'EPERM', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')) return 'busy'
    throw error
  }
  if (!statIfPresent(backup)) return 'ready'
  const saved = portableTrayBackupSchema.parse(JSON.parse(fs.readFileSync(backup, 'utf8')))
  const settings = statIfPresent(config) ? legacySettingsSchema.parse(JSON.parse(fs.readFileSync(config, 'utf8'))) : {}
  if (Object.hasOwn(saved, 'trayOnClose')) settings.trayOnClose = saved.trayOnClose
  else delete settings.trayOnClose
  if (saved.configExisted || Object.keys(settings).length) {
    const temporary = config + '.' + randomUUID() + '.tmp'
    try {
      fs.writeFileSync(temporary, JSON.stringify(settings), { flag: 'wx' })
      fs.renameSync(temporary, config)
    } finally {
      fs.rmSync(temporary, { force: true })
    }
  } else {
    fs.rmSync(config, { force: true })
  }
  fs.unlinkSync(backup)
  return 'ready'
}

export function isLegacyPortableDefaultProfile(profile: string, portableDir: string): boolean {
  if (!sameLocation(profile, path.join(portableDir, 'data'))) return false
  const configFile = application.getPath('v1.home_config_file')
  if (!statIfPresent(configFile)) return true
  const { appDataPath } = legacyConfigSchema.parse(JSON.parse(fs.readFileSync(configFile, 'utf8')))
  const executable = path.join(portableDir, PORTABLE_KEY)
  const configured =
    typeof appDataPath === 'string' ? appDataPath : findExecutableEntry(appDataPath ?? [], executable)?.dataPath
  return !configured || sameLocation(profile, configured)
}

function findExecutableEntry(entries: { executablePath: string; dataPath: string }[], executable: string) {
  const exact = entries.find((entry) => sameLocation(entry.executablePath, executable))
  const legacy = legacyExecutableKey(executable)
  return exact ?? (legacy ? entries.find((entry) => sameLocation(entry.executablePath, legacy)) : undefined)
}

export type LegacyUpgradeProfile = { kind: 'legacy' | 'recover'; path: string }

/** Classifies a selected profile without redirecting or writing it. */
export function findLegacyUpgradeProfile(): LegacyUpgradeProfile | undefined {
  const current = application.getPath('app.userdata')
  const exe = getNormalizedExecutablePath()
  const configured = app.isPackaged ? bootConfigService.get('app.user_data_path')?.[exe] : undefined
  if (configured && !isUsableDataDir(configured)) throw new Error(`Data directory unavailable: ${configured}`)
  const state = inspectLegacyProfile(current)
  if (state === 'ready') return undefined
  if (state === 'legacy') return { kind: 'legacy', path: current }
  if (!app.isPackaged || configured) return undefined

  const configFile = application.getPath('v1.home_config_file')
  if (!statIfPresent(configFile)) return undefined
  const { appDataPath } = legacyConfigSchema.parse(JSON.parse(fs.readFileSync(configFile, 'utf8')))
  const entries =
    typeof appDataPath === 'string' ? [{ executablePath: exe, dataPath: appDataPath }] : (appDataPath ?? [])
  const exact = findExecutableEntry(entries, exe)
  const candidates = exact
    ? [exact]
    : isPortableExecutable(exe)
      ? []
      : entries.filter((entry) => !isPortableExecutable(entry.executablePath))
  for (const entry of candidates) {
    if (sameLocation(entry.dataPath, current)) continue
    if (!path.isAbsolute(entry.dataPath) || !isUsableDataDir(entry.dataPath)) {
      throw new Error(`Data directory unavailable: ${entry.dataPath}`)
    }
    const candidate = inspectLegacyProfile(entry.dataPath)
    if (candidate !== 'fresh') return { kind: candidate === 'ready' ? 'recover' : 'legacy', path: entry.dataPath }
  }
  return undefined
}
