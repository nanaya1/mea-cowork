import { readFileSync } from 'node:fs'

import { BrowserWindow, dialog, type MessageBoxOptions, net, safeStorage, shell } from 'electron'
import * as z from 'zod'

import { application } from '@application'
import { loggerService } from '@logger'
import { isWin } from '@main/core/platform'
import {
  type PersonalProfile,
  resolvePersonalProfileLocation,
  resolvePersonalRuntimeLocation
} from '@main/core/preboot/personalProfileLocation'
import {
  commitPersonalProfile,
  personalCredentialPath,
  readPersonalProfileSelection,
  writePersonalCredential,
  writePersonalProfileSelection
} from '@main/core/preboot/personalProfileSelection'
import { PersonalProfileStopError, PersonalProfileSwitch } from '@main/core/preboot/personalProfileSwitch'
import { getPersonalDataRoot } from '@main/core/preboot/userDataLocation'
import { t } from '@main/i18n'

import { readPersonalAccountData } from './personalAccountLogin'
import {
  parsePersonalOAuthCredential,
  personalAccountEndpoint,
  type PersonalOAuthCredential,
  PersonalOAuthExpiredError,
  type PersonalOAuthSession,
  refreshPersonalOAuthCredential,
  revokePersonalOAuthCredential,
  startPersonalOAuth
} from './personalAccountOAuth'
import {
  canImportPersonalLegacyData,
  PersonalLegacyDestinationBusyError,
  stagePersonalLegacyData
} from './personalLegacyImport'
import { PersonalModelPreparationTimeoutError, waitForPersonalModelConfig } from './personalModelConfig'
import { applyPersonalModelSnapshot } from './personalModelSync'

const logger = loggerService.withContext('PersonalAccountRuntime')

let accountGeneration = 0
let busy = false
let stoppedRuntime = false
let resourceGeneration = 0
let modelSync: { controller: AbortController; promise: Promise<number | null> } | undefined
// let modelSyncStatus: 'not_synced' | 'sync_failed' | 'no_models' | 'ready' = 'not_synced'
let modelSyncStatus: 'not_synced' | 'preparing' | 'preparing_timeout' | 'sync_failed' | 'no_models' | 'ready' =
  'not_synced'

export function getPersonalModelSyncStatus() {
  return modelSyncStatus
}

export async function checkPersonalAccountCredential(
  signal: AbortSignal
): Promise<'valid' | 'expired' | 'unavailable'> {
  const root = getPersonalDataRoot()
  const profile = readPersonalProfileSelection(root)
  if (profile.kind !== 'account' || stoppedRuntime) return 'unavailable'
  try {
    const response = await accountRequest(root, profile, '/api/v1/client/user/self', signal)
    if (!response.ok) return 'unavailable'
    const body = await response.json()
    return body?.serverInstanceId === profile.serverInstanceId && String(body.id) === profile.userId
      ? 'valid'
      : 'unavailable'
  } catch (error) {
    return error instanceof PersonalOAuthExpiredError ? 'expired' : 'unavailable'
  }
}

export function syncPersonalModelConfig(): Promise<number | null> {
  if (stoppedRuntime) return Promise.resolve(null)
  if (!modelSync) {
    modelSyncStatus = 'not_synced'
    const controller = new AbortController()
    const promise = syncActivePersonalModels(controller.signal)
      .then(
        (count) => {
          if (count !== null) modelSyncStatus = count === 0 ? 'no_models' : 'ready'
          return count
        },
        (error: unknown) => {
          if (controller.signal.aborted) return null
          // modelSyncStatus = 'sync_failed'
          modelSyncStatus = error instanceof PersonalModelPreparationTimeoutError ? 'preparing_timeout' : 'sync_failed'
          throw error
        }
      )
      .finally(() => {
        modelSync = undefined
      })
    modelSync = { controller, promise }
  }
  return modelSync.promise
}

let refresh: { file: string; promise: Promise<PersonalOAuthCredential> } | undefined
let expiredLogin = false

export function wasPersonalLoginExpired(): boolean {
  return expiredLogin
}

function readCredential(file: string): PersonalOAuthCredential {
  const credential = parsePersonalOAuthCredential(safeStorage.decryptString(readFileSync(file)))
  if (!credential) throw new PersonalOAuthExpiredError('雪浪工匠 sign-in must be renewed')
  return credential
}

function refreshAccount(root: string, profile: PersonalProfile, file: string, credential: PersonalOAuthCredential) {
  if (refresh?.file === file) return refresh.promise
  if (credential.refreshPending) throw new PersonalOAuthExpiredError('雪浪工匠 sign-in must be renewed')
  if (!net.isOnline()) throw new Error('雪浪工匠 token refresh requires a network connection')
  // A lost rotation response must not cause a replay, including after restart.
  writePersonalCredential(
    root,
    profile,
    safeStorage.encryptString(JSON.stringify({ ...credential, refreshPending: true }))
  )
  const promise = refreshPersonalOAuthCredential(credential)
    .then((updated) => {
      if (stoppedRuntime || readCredential(file).refreshToken !== credential.refreshToken) {
        void revokePersonalOAuthCredential(updated).catch(() => undefined)
        throw new Error('雪浪工匠 account changed during refresh')
      }
      writePersonalCredential(root, profile, safeStorage.encryptString(JSON.stringify(updated)))
      return updated
    })
    .catch((error) => {
      // Once rotation starts, we cannot safely retry the old refresh token.
      if (stoppedRuntime || readCredential(file).refreshToken !== credential.refreshToken) throw error
      throw new PersonalOAuthExpiredError('雪浪工匠 sign-in must be renewed', { cause: error })
    })
    .finally(() => {
      if (refresh?.promise === promise) refresh = undefined
    })
  refresh = { file, promise }
  return promise
}

const ticketPath = '/api/v1/client/auth/personal-web-ticket'
const webTicket = z.object({
  code: z.literal(200),
  data: z.object({
    ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    expiresIn: z.number().int().positive().max(60),
    userId: z.string().min(1)
  })
})

class WebAuthorizationRequired extends Error {}

// MEA:personal-profile-startup Keep the ticket in main and reject a switch even if the same user signs back in.
export async function openPersonalManagementCenter(): Promise<'opened' | 'reauthorize' | 'failed'> {
  const generation = accountGeneration
  try {
    if (busy) return 'failed'
    const session = requirePersonalResourceSession()
    const origin = personalAccountEndpoint()
    const response = await session.request(ticketPath, AbortSignal.timeout(30_000))
    if (response.status === 401) return 'reauthorize'
    const body = await response.json().catch(() => null)
    if (
      response.status === 403 &&
      (response.headers.get('WWW-Authenticate')?.includes('insufficient_scope') || body?.error === 'insufficient_scope')
    )
      return 'reauthorize'
    const result = webTicket.safeParse(body)
    if (response.status !== 200 || !result.success || result.data.data.userId !== session.userId) {
      if (typeof body?.requestId === 'string') logger.warn('Management ticket rejected', { requestId: body.requestId })
      return 'failed'
    }
    session.assertCurrent()
    if (generation !== accountGeneration || origin !== personalAccountEndpoint()) return 'failed'
    const url = new URL('/personal-client/callback', origin)
    url.hash = 'ticket=' + result.data.data.ticket
    await shell.openExternal(url.href)
    return 'opened'
  } catch (error) {
    return error instanceof WebAuthorizationRequired || error instanceof PersonalOAuthExpiredError
      ? 'reauthorize'
      : 'failed'
  }
}

async function accountRequest(
  root: string,
  profile: PersonalProfile,
  path: string,
  signal: AbortSignal,
  json?: unknown
) {
  const file = personalCredentialPath(root, profile)
  const generation = accountGeneration
  const isTicket = path === ticketPath
  const request = (credential: PersonalOAuthCredential) => {
    if (isTicket && !credential.scope?.split(' ').includes('client:web:login')) throw new WebAuthorizationRequired()
    return fetch(`${credential.origin}${path}`, {
      credentials: 'omit',
      redirect: 'error',
      method: isTicket || json !== undefined ? 'POST' : 'GET',
      headers: {
        ...(isTicket ? { Accept: 'application/json' } : {}),
        Authorization: `Bearer ${credential.accessToken}`,
        ...(json === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body: json === undefined ? undefined : JSON.stringify(json),
      signal
    })
  }
  try {
    const credential = readCredential(file)
    if (credential.expiresAt <= Date.now()) return request(await refreshAccount(root, profile, file, credential))
    const response = await request(credential)
    if (response.status !== 401) return response
    const latest = readCredential(file)
    return request(
      latest.accessToken !== credential.accessToken ? latest : await refreshAccount(root, profile, file, latest)
    )
  } catch (error) {
    if (error instanceof PersonalOAuthExpiredError) {
      setImmediate(() => {
        if (generation !== accountGeneration) return
        const current = readPersonalProfileSelection(root)
        if (resolvePersonalProfileLocation(root, current) === resolvePersonalProfileLocation(root, profile)) {
          void changePersonalAccount(null, { cancel: '', proceed: '' }, true).catch(() => undefined)
        }
      })
    }
    throw error
  }
}

/** 主进程资源请求复用个人 OAuth 刷新流程，调用方只接触账号身份与响应。 */
export function requirePersonalResourceSession() {
  const generation = resourceGeneration
  const root = getPersonalDataRoot()
  const profile = readPersonalProfileSelection(root)
  if (profile.kind !== 'account' || stoppedRuntime) throw new Error('请先登录雪浪工匠账号')

  const assertCurrent = () => {
    const current = readPersonalProfileSelection(root)
    if (
      generation !== resourceGeneration ||
      stoppedRuntime ||
      current.kind !== 'account' ||
      current.serverInstanceId !== profile.serverInstanceId ||
      current.userId !== profile.userId
    ) {
      throw new Error('雪浪工匠账号已切换，请重新打开资源目录')
    }
  }

  return {
    serverInstanceId: profile.serverInstanceId,
    userId: profile.userId,
    assertCurrent,
    request: async (path: `/api/v1/client/${string}`, signal: AbortSignal, json?: unknown) => {
      assertCurrent()
      const response = await accountRequest(root, profile, path, signal, json)
      assertCurrent()
      return response
    }
  }
}

async function syncActivePersonalModels(signal: AbortSignal): Promise<number | null> {
  const root = getPersonalDataRoot()
  const profile = readPersonalProfileSelection(root)
  if (profile.kind !== 'account' || stoppedRuntime) return null
  /*
  const snapshot = await readPersonalAccountData(
    await accountRequest(
      root,
      profile,
      '/api/v1/client/model/config',
      AbortSignal.any([signal, AbortSignal.timeout(30_000)])
    )
  )
  */
  // MEA:personal-profile-startup 登录不等待远端建Key；只读配置在当前账号生命周期内限时收敛。
  const snapshot = await waitForPersonalModelConfig(
    async (requestSignal) =>
      readPersonalAccountData(
        await accountRequest(
          root,
          profile,
          '/api/v1/client/model/config',
          AbortSignal.any([requestSignal, AbortSignal.timeout(30_000)])
        )
      ),
    profile,
    signal,
    () => {
      modelSyncStatus = 'preparing'
    }
  )
  const current = readPersonalProfileSelection(root)
  if (
    signal.aborted ||
    stoppedRuntime ||
    resolvePersonalProfileLocation(root, current) !== resolvePersonalProfileLocation(root, profile)
  )
    return null
  return applyPersonalModelSnapshot(snapshot, profile)
}

export async function getPersonalAccountPhone() {
  const session = requirePersonalResourceSession()
  const response = await session.request('/api/v1/client/user/detail', AbortSignal.timeout(10_000))
  const account = z
    .object({ id: z.number().int(), serverInstanceId: z.string(), phone: z.string().trim().nullish() })
    .parse(await readPersonalAccountData(response))
  session.assertCurrent()
  if (account.serverInstanceId !== session.serverInstanceId || String(account.id) !== session.userId) return null
  return account.phone || null
}

export async function getPersonalAccountDetails(): Promise<{ username: string; displayName: string | null } | null> {
  const profile = readPersonalProfileSelection(getPersonalDataRoot())
  if (profile.kind !== 'account' || stoppedRuntime || !profile.username) return null
  return { username: profile.username, displayName: profile.displayName ?? null }
}

export async function updatePersonalDisplayName(showName: string) {
  if (busy || stoppedRuntime) throw new Error('雪浪工匠 account is changing')
  const root = getPersonalDataRoot()
  const profile = readPersonalProfileSelection(root)
  if (profile.kind !== 'account' || !profile.username) throw new Error('Sign in to edit the 雪浪工匠 display name')

  busy = true
  try {
    const response = await accountRequest(
      root,
      profile,
      '/api/v1/client/user/editDisplayName',
      AbortSignal.timeout(10_000),
      {
        showName
      }
    )
    if (response.status === 403 && response.headers.get('WWW-Authenticate')?.includes('error="insufficient_scope"')) {
      return { status: 'authorization_required' } as const
    }
    if (response.status === 404 || response.status === 405) return { status: 'unsupported' } as const
    if (!response.ok) throw new Error('雪浪工匠 display name update failed')
    const body = await response.json()
    // Older Cowork builds report unknown routes with the business error envelope.
    if (body?.code === 10001) return { status: 'unsupported' } as const
    const { showName: displayName } = z.object({ showName: z.string().trim().min(1).max(100) }).parse(body)
    writePersonalProfileSelection(root, { ...profile, displayName })
    return { status: 'updated', account: { username: profile.username, displayName } } as const
  } finally {
    busy = false
  }
}

export async function authorizePersonalDisplayNameEditing() {
  const root = getPersonalDataRoot()
  const profile = readPersonalProfileSelection(root)
  if (profile.kind !== 'account' || busy || stoppedRuntime) throw new Error('雪浪工匠 account is unavailable')
  return startPersonalOAuth(async (session) => {
    const current = readPersonalProfileSelection(root)
    if (
      current.kind !== 'account' ||
      current.serverInstanceId !== profile.serverInstanceId ||
      current.userId !== profile.userId ||
      session.serverInstanceId !== profile.serverInstanceId ||
      session.userId !== profile.userId
    ) {
      return false
    }
    return (await changePersonalAccount(session, { cancel: '', proceed: '' })) === 'updated'
  })
}

let legacyImport:
  | { username: string; phase: 'prompt' | 'migrating' | 'failed'; decide?: (migrate: boolean) => void }
  | undefined

export function getPersonalLegacyImportStatus() {
  return legacyImport ? { username: legacyImport.username, phase: legacyImport.phase } : null
}

export function choosePersonalLegacyImport(migrate: boolean): boolean {
  const pending = legacyImport
  if (!pending?.decide) return false
  const decide = pending.decide
  pending.decide = undefined
  pending.phase = 'migrating'
  decide(migrate)
  return true
}

export async function changePersonalAccount(
  input: PersonalOAuthSession | null,
  confirmation: { title?: string; cancel: string; proceed: string },
  expired = false
): Promise<'updated' | 'cancelled' | 'busy' | 'recovered' | 'relaunching' | 'stop_failed'> {
  if (busy || stoppedRuntime) return 'busy'
  busy = true
  accountGeneration++
  let releaseWorkAdmission: (() => void) | undefined
  try {
    const root = getPersonalDataRoot()
    const previous = readPersonalProfileSelection(root)
    let target: PersonalProfile = { kind: 'guest' }
    let credential: Buffer | undefined
    let logoutCredential: PersonalOAuthCredential | undefined
    if (input) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Personal account authentication is unavailable')
      target = {
        kind: 'account',
        serverInstanceId: input.serverInstanceId,
        userId: input.userId,
        username: input.username,
        displayName: input.displayName
      }
      if (
        previous.kind === 'account' &&
        (previous.serverInstanceId !== target.serverInstanceId || previous.userId !== target.userId)
      ) {
        throw new Error('Sign out before signing in to a different account')
      }
      credential = safeStorage.encryptString(JSON.stringify(input.credential))
    } else if (previous.kind === 'account') {
      try {
        logoutCredential = readCredential(personalCredentialPath(root, previous))
      } catch {
        /* Local sign-out can proceed. */
      }
    }

    if (resolvePersonalProfileLocation(root, previous) === resolvePersonalProfileLocation(root, target)) {
      if (credential) writePersonalCredential(root, target, credential)
      if (input) {
        expiredLogin = false
        writePersonalProfileSelection(root, target)
        void (modelSync?.promise ?? Promise.resolve())
          .catch(() => undefined)
          .then(syncPersonalModelConfig)
          .catch(() => undefined)
      }
      return 'updated'
    }

    let migration: Awaited<ReturnType<typeof stagePersonalLegacyData>> | undefined
    if (input && canImportPersonalLegacyData(root, target)) {
      const pending: NonNullable<typeof legacyImport> = { username: input.username, phase: 'prompt' }
      legacyImport = pending
      try {
        while (
          await new Promise<boolean>((resolve) => {
            pending.decide = resolve
          })
        ) {
          try {
            migration = await stagePersonalLegacyData(root, target)
            break
          } catch (error) {
            const destinationBusy = error instanceof PersonalLegacyDestinationBusyError
            logger.warn('Could not prepare the local data migration', (destinationBusy ? error.cause : error) as Error)
            // MEA:personal-profile-startup Chromium can retain Windows file handles after sign-out.
            if (isWin && destinationBusy) {
              const { response } = await dialog.showMessageBox({
                type: 'warning',
                message: t('dialog.personal_profile.import_restart'),
                buttons: [t('dialog.legacy_upgrade.cancel'), t('dialog.personal_profile.restart')],
                defaultId: 1,
                cancelId: 0,
                noLink: true
              })
              if (response === 1) {
                application.relaunch()
                return 'relaunching'
              }
            }
            pending.phase = 'failed'
          }
        }
      } finally {
        legacyImport = undefined
      }
    }

    const switchTitle = t('dialog.personal_profile.title')
    const recoveryMessage = t('dialog.personal_profile.recovery_failed')
    const recoveredMessage = t('dialog.personal_profile.restored')
    const recoveryButtons = [t('dialog.legacy_upgrade.retry'), t('dialog.personal_profile.restart')]
    const recoverSource = async (error: unknown): Promise<'recovered' | 'relaunching'> => {
      logger.warn('Data-space switch failed; restoring previous space', error as Error)
      for (;;) {
        try {
          await application.retryDataSpaceTeardown()
          if (migration) {
            await migration.rollback()
            migration = undefined
          }
          await application.activateDataSpace(resolvePersonalRuntimeLocation(root, previous), previous.kind)
          return 'recovered'
        } catch (recoveryError) {
          logger.warn('Previous data space could not be restored', recoveryError as Error)
          const { response } = await dialog.showMessageBox({
            type: 'error',
            title: switchTitle,
            message: recoveryMessage,
            buttons: recoveryButtons,
            defaultId: 0,
            cancelId: 0
          })
          if (response === 1) {
            application.relaunchAfterPersonalProfileSwitch()
            return 'relaunching'
          }
        }
      }
    }

    const work = application.holdPersonalProfileWorkAdmission()
    releaseWorkAdmission = () => work.dispose()
    const hasWork = work.generation || work.upload
    const coordinator = new PersonalProfileSwitch({
      confirmSwitch: async () => {
        if (expired || (input && !hasWork)) return true
        // MEA:personal-profile-startup Describe the action the user chose when warning about active work.
        const signingOut = input === null
        const message = signingOut
          ? work.generation && work.upload
            ? t('dialog.personal_profile.confirm_signout_work')
            : work.generation
              ? t('dialog.personal_profile.confirm_signout_generation')
              : work.upload
                ? t('dialog.personal_profile.confirm_signout_upload')
                : t('dialog.personal_profile.confirm_signout')
          : work.generation && work.upload
            ? t('dialog.personal_profile.confirm')
            : work.generation
              ? t('dialog.personal_profile.confirm_generation')
              : t('dialog.personal_profile.confirm_upload')
        const proceed = hasWork
          ? signingOut
            ? t('dialog.personal_profile.stop_and_signout')
            : t('dialog.personal_profile.stop_and_switch')
          : confirmation.proceed
        const options: MessageBoxOptions = {
          type: 'question',
          title: confirmation.title ?? switchTitle,
          message,
          buttons: [confirmation.cancel, proceed],
          defaultId: 0,
          cancelId: 0
        }
        const parent = BrowserWindow.getFocusedWindow()
        const { response } = await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options))
        return response === 1
      },
      stopCurrentProfile: async () => {
        resourceGeneration++
        stoppedRuntime = true
        const sync = modelSync
        sync?.controller.abort()
        await sync?.promise.catch(() => undefined)
        try {
          return await application.preparePersonalProfileSwitch()
        } finally {
          if (!application.isQuitting) stoppedRuntime = false
        }
      },
      commitSelection: (profile) => {
        commitPersonalProfile(root, previous, profile, credential)
        expiredLogin = expired
      },
      activateProfile: (profile, commit) =>
        application.activateDataSpace(resolvePersonalRuntimeLocation(root, profile), profile.kind, commit),
      recoverSource
    })
    const result = await coordinator.switchTo(target).catch(async (error) => {
      if (application.isQuitting) return recoverSource(error)
      await migration?.rollback()
      if (error instanceof PersonalProfileStopError && !input && !expired) {
        logger.warn('Could not stop the current data space for sign-out', error)
        return 'stop_failed' as const
      }
      throw error
    })
    if (result === 'updated') {
      await migration
        ?.finish()
        .catch((error: unknown) => logger.warn('Could not remove empty import backup', error as Error))
    } else if (result === 'cancelled') {
      await migration?.rollback()
    }
    if (result === 'updated' && logoutCredential) {
      void revokePersonalOAuthCredential(logoutCredential).catch(() => undefined)
    }
    if (result === 'updated' || result === 'recovered') {
      stoppedRuntime = false
      modelSyncStatus = 'not_synced'
      application.get('MainWindowService').showMainWindow()
      if (result === 'recovered') {
        // dialog.showErrorBox(switchTitle, recoveredMessage)
        // MEA:personal-profile-startup Show recovery feedback after the retained window displays its renderer.
        const window = await application.get('WindowManager').waitForMainWindowReady()
        if (window) {
          void dialog
            .showMessageBox(window, { type: 'info', title: switchTitle, message: recoveredMessage, noLink: true })
            .catch((error: unknown) => logger.warn('Could not show data-space recovery confirmation', error as Error))
        }
      }
      void syncPersonalModelConfig().catch(() => undefined)
    }
    return result
  } finally {
    releaseWorkAdmission?.()
    busy = false
  }
}
