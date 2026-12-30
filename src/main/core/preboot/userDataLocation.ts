import fs from 'node:fs'
import path from 'node:path'

import { app, dialog } from 'electron'

import { loggerService } from '@logger'
// eslint-disable-next-line barrel/closed -- preboot 最底层不能经 profiles barrel 提前加载服务注册表。
import { isProfileIsolationEnabled } from '@main/core/profiles/ProfileFeatureFlag'
import {
  BOOT_CONFIG_PATH,
  DEV_PROFILE_ROOT,
  LEGACY_BOOT_CONFIG_PATH,
  resolveDevUserDataPath
} from '@main/core/paths/constants'
import { isLinux, isPortable, isWin } from '@main/core/platform'
import { selectDataSpaceSessions } from '@main/core/window/dataSpaceSession'
import { bootConfigService } from '@main/data/bootConfig'

import { APPIMAGE_KEY, legacyExecutableKey, PORTABLE_KEY } from './executableKeys'
import { recoverPersonalLegacyImport } from './personalLegacyImportState'
import { resolvePersonalRuntimeLocation } from './personalProfileLocation'
import { readPersonalProfileSelection, recoverPersonalProfileCommit } from './personalProfileSelection'

const logger = loggerService.withContext('Preboot')
let personalDataRoot: string | undefined

/**
 * Whether this process runs with enterprise profile isolation. In that mode the
 * personal profile location is never activated (`main.ts` skips
 * `requirePersonalProfileLocation()`), so every personal-edition surface that
 * reads the personal data root must short-circuit instead of throwing.
 */
export function isProfileIsolationRuntime(): boolean {
  return isProfileIsolationEnabled({
    isPackaged: app.isPackaged,
    profileIsolationEnabled: bootConfigService.get('app.profile_isolation_enabled'),
    env: process.env
  })
}
export interface PersonalDataSpace {
  root: string
  kind: 'guest' | 'account'
}

let activePersonalDataSpace: PersonalDataSpace | undefined

export function setActivePersonalDataSpace(dataSpace: PersonalDataSpace): void {
  activePersonalDataSpace = dataSpace
}

export function isPersonalAccountSpace(): boolean {
  return activePersonalDataSpace?.kind === 'account'
}

export function getPersonalDataRoot(): string {
  if (!personalDataRoot) throw new Error('Personal data root has not been initialized')
  return personalDataRoot
}

/**
 * Data root for the "app data path" surface (settings, diagnostics, backups).
 * Profile-isolated runs have no personal data root; their equivalent is the
 * active profile's userData, which is where the user's data actually lives.
 */
export function getAppDataPath(): string {
  return personalDataRoot ?? app.getPath('userData')
}

export function getPersonalBackupScope(): string {
  if (activePersonalDataSpace?.kind !== 'account') return 'mea-guest'
  return `mea-account-${path.basename(activePersonalDataSpace.root)}`
}

/**
 * "userData" in this module means Electron's complete OS-level userData
 * directory, including user content, Chromium state, and — on Windows and
 * Linux — application logs. macOS normally keeps logs in ~/Library/Logs;
 * dev profile-root mode keeps them under the configured root on every OS.
 */

export function getNormalizedExecutablePath(): string {
  if (isLinux && process.env.APPIMAGE) {
    return path.join(path.dirname(process.env.APPIMAGE), APPIMAGE_KEY)
  }
  if (isWin && isPortable) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR || '', PORTABLE_KEY)
  }
  return app.getPath('exe')
}

export function canonicalizeUserDataPath(userDataPath: string): string {
  if (!path.isAbsolute(userDataPath)) {
    throw new Error(`userData path must be absolute: ${userDataPath}`)
  }
  return path.normalize(userDataPath)
}

/**
 * Resolve Electron's userData directory before the path registry is frozen.
 * Pending relocation is deliberately not executed here: after the source path
 * is resolved and its single-instance lock is acquired, the
 * `services/userDataRelocation` domain owns validation, copy/switch, commit,
 * progress UI, and relaunch (`runUserDataRelocation()` called from main.ts).
 * The `app.user_data_path` mapping read below is written by that domain's
 * commit step.
 *
 * Electron derives sessionData lazily from userData when no explicit
 * sessionData path was set. Keeping this setPath call before app.whenReady()
 * therefore carries Cookies, Local Storage, IndexedDB, and other Chromium
 * storage to the selected directory as well.
 */
export function resolveUserDataLocation(): void {
  if (!app.isPackaged) {
    const devPath = resolveDevUserDataPath()
    if (DEV_PROFILE_ROOT) {
      const tempPath = path.join(DEV_PROFILE_ROOT, 'home', 'temp')
      fs.mkdirSync(devPath, { recursive: true })
      fs.mkdirSync(tempPath, { recursive: true })
      app.setPath('temp', tempPath)
    }
    app.setPath('userData', devPath)
    logger.info(DEV_PROFILE_ROOT ? 'userData set from dev profile root' : 'userData set with dev suffix', { devPath })
    return
  }

  const exe = getNormalizedExecutablePath()
  const mappings = bootConfigService.get('app.user_data_path') ?? {}
  const legacyExe = legacyExecutableKey(exe)
  let resolved = mappings[exe]
  if (resolved === undefined && legacyExe && mappings[legacyExe]) {
    resolved = mappings[legacyExe]
    bootConfigService.set('app.user_data_path', { ...mappings, [exe]: resolved })
  }
  if (!resolved && !fs.existsSync(BOOT_CONFIG_PATH) && fs.existsSync(LEGACY_BOOT_CONFIG_PATH)) {
    // The old directory may be shared with Cherry. Only adopt this executable's mapping.
    try {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_BOOT_CONFIG_PATH, 'utf8'))
      const previousMappings = legacy?.['app.user_data_path']
      const previous = previousMappings?.[exe] ?? (legacyExe && previousMappings?.[legacyExe])
      if (typeof previous === 'string' && path.isAbsolute(previous) && isUsableDataDir(previous)) {
        resolved = previous
        bootConfigService.set('app.user_data_path', { ...mappings, [exe]: previous })
      }
    } catch (error) {
      logger.warn('Unable to read legacy data location', error as Error)
    }
  }
  if (resolved && isUsableDataDir(resolved)) {
    app.setPath('userData', resolved)
    logger.info('userData set from BootConfig', { exe, resolved })
    return
  }

  if (isPortable) {
    const portableDir = process.env.PORTABLE_EXECUTABLE_DIR
    const portablePath = path.join(portableDir || app.getPath('exe'), 'data')
    app.setPath('userData', portablePath)
    logger.info('userData set for portable build', { portablePath })
  }
}

/**
 * A usable data directory must be readable, writable, and searchable. This is
 * shared with v1-to-v2 migration path selection so both startup paths enforce
 * the same filesystem bar.
 */
export function isUsableDataDir(value: string): boolean {
  try {
    if (!fs.statSync(value).isDirectory()) return false
    fs.accessSync(value, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

// MEA:personal-profile-startup Select the account only after locking the shared root.
export function activatePersonalProfileLocation(): PersonalDataSpace {
  const dataRoot = app.getPath('userData')
  personalDataRoot = dataRoot
  recoverPersonalProfileCommit(dataRoot, true)
  const profile = readPersonalProfileSelection(dataRoot)
  recoverPersonalLegacyImport(dataRoot, profile)
  // const location = resolvePersonalProfileLocation(dataRoot, profile)
  const location = resolvePersonalRuntimeLocation(dataRoot, profile)
  const logs = path.join(location, 'SpaceLogs')
  fs.mkdirSync(logs, { recursive: true })
  app.setPath('logs', logs)
  loggerService.setLogsDir(logs)
  // Both Electron paths stay at the base root. Account windows open their own storage explicitly.
  app.setPath('sessionData', dataRoot)
  const dataSpace = { root: location, kind: profile.kind }
  selectDataSpaceSessions(location, dataRoot)
  setActivePersonalDataSpace(dataSpace)
  return dataSpace
}

export function requirePersonalProfileLocation(): PersonalDataSpace {
  try {
    return activatePersonalProfileLocation()
  } catch (error) {
    logger.error('Personal profile could not be loaded', error as Error)
    dialog.showErrorBox('雪浪工匠', 'Unable to open the selected local data space.')
    process.exit(1)
  }
}

export const getLegacyNormalizedExecutablePath = getNormalizedExecutablePath
