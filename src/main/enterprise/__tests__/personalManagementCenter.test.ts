import { shell } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { checkPersonalAccountCredential, openPersonalManagementCenter } from '../personalAccountRuntime'

const profile = vi.hoisted(() => ({ kind: 'account', serverInstanceId: 'server', userId: '7' }))
const origin = 'https://cowork.example'
const data = { ticket: 'a'.repeat(43), expiresIn: 60, userId: '7' }
const request = vi.fn()
let expired = false
let refreshPending: true | undefined
let scope: string | undefined

vi.mock('@main/core/preboot/userDataLocation', () => ({ getPersonalDataRoot: () => '/test' }))
vi.mock('@main/core/preboot/personalProfileSelection', () => ({
  readPersonalProfileSelection: () => ({ ...profile }),
  writePersonalCredential: vi.fn(),
  personalCredentialPath: () => import.meta.filename
}))
vi.mock('electron', () => ({
  net: { isOnline: () => true },
  shell: { openExternal: vi.fn() },
  safeStorage: {
    encryptString: (value: string) => Buffer.from(value),
    decryptString: () =>
      JSON.stringify({
        origin,
        clientId: 'desktop',
        accessToken: 'access',
        refreshToken: 'refresh',
        expiresAt: expired ? 1 : Date.now() + 60000,
        refreshPending,
        scope
      })
  }
}))
vi.mock('../personalModelSync', () => ({}))
vi.mock('../personalLegacyImport', () => ({}))

beforeEach(() => {
  vi.clearAllMocks()
  expired = false
  refreshPending = undefined
  vi.stubEnv('MAIN_VITE_ORG_SERVER_BASE_URL', origin)
  vi.stubEnv('MAIN_VITE_PERSONAL_OAUTH_CLIENT_ID', 'desktop')
  vi.stubGlobal('fetch', request)
  scope = 'client:access client:web:login'
  profile.userId = '7'
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it.each([true, false])('requires login after a lost refresh result (pending=%s)', async (pending) => {
  expired = true
  refreshPending = pending ? true : undefined
  if (!pending) request.mockRejectedValueOnce(new Error('connection lost'))
  const schedule = vi.spyOn(globalThis, 'setImmediate').mockImplementation(() => ({}) as NodeJS.Immediate)
  try {
    expect(await checkPersonalAccountCredential(new AbortController().signal)).toBe('expired')
    expect(schedule).toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(pending ? 0 : 1)
  } finally {
    schedule.mockRestore()
  }
})

it('requests a fresh ticket without a body and only opens the trusted callback', async () => {
  request.mockImplementation(() => Promise.resolve(Response.json({ code: 200, data })))
  expect(await openPersonalManagementCenter()).toBe('opened')
  expect(await openPersonalManagementCenter()).toBe('opened')
  expect(request).toHaveBeenCalledTimes(2)
  expect(request).toHaveBeenCalledWith(
    origin + '/api/v1/client/auth/personal-web-ticket',
    expect.objectContaining({
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer access', Accept: 'application/json' },
      body: undefined
    })
  )
  expect(shell.openExternal).toHaveBeenCalledWith(origin + '/personal-client/callback#ticket=' + data.ticket)
})

it.each([undefined, 'client:access'])('requires new consent for scope %s', async (value) => {
  scope = value
  expect(await openPersonalManagementCenter()).toBe('reauthorize')
  expect(request).not.toHaveBeenCalled()
})

it.each([{ ticket: 'bad' }, { expiresIn: 0 }, { userId: '8' }, { userId: 7 }])(
  'rejects invalid data %j',
  async (invalid) => {
    request.mockResolvedValueOnce(Response.json({ code: 200, data: { ...data, ...invalid } }))
    expect(await openPersonalManagementCenter()).toBe('failed')
    expect(shell.openExternal).not.toHaveBeenCalled()
  }
)

it('discards a ticket after account change', async () => {
  request.mockImplementationOnce(async () => {
    profile.userId = '8'
    return Response.json({ code: 200, data })
  })
  expect(await openPersonalManagementCenter()).toBe('failed')
  expect(shell.openExternal).not.toHaveBeenCalled()
})

it('prompts for renewed consent when the server denies the scope', async () => {
  request.mockResolvedValueOnce(
    new Response(null, { status: 403, headers: { 'WWW-Authenticate': 'Bearer error="insufficient_scope"' } })
  )
  expect(await openPersonalManagementCenter()).toBe('reauthorize')
  expect(shell.openExternal).not.toHaveBeenCalled()
})
