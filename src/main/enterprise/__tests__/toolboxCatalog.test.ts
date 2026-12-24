import { beforeEach, describe, expect, it, vi } from 'vitest'

import { refreshToolbox, openToolboxItem, readToolboxCover } from '../toolboxCatalog'
import { prepareToolView } from '../toolboxWebview'

const mock = vi.hoisted(() => ({
  request: vi.fn(),
  open: vi.fn(),
  before: vi.fn(),
  assertCurrent: vi.fn()
}))
vi.mock('electron', () => ({ shell: { openExternal: mock.open } }))
vi.mock('@main/core/window/dataSpaceSession', () => ({
  getDataSpaceSession: () => ({
    setPermissionCheckHandler: vi.fn(),
    setPermissionRequestHandler: vi.fn(),
    on: vi.fn(),
    webRequest: { onBeforeRequest: mock.before }
  })
}))
vi.mock('../personalAccountRuntime', () => ({
  requirePersonalResourceSession: () => ({
    serverInstanceId: 'test',
    userId: '42',
    request: mock.request,
    assertCurrent: mock.assertCurrent
  })
}))
const identity = { serverInstanceId: 'test', userId: 42, tenantId: 10 }
const item = { name: 'Demo', code: 'demo', openMode: 'EMBEDDED' }
const data = { ...identity, enabled: true, items: [item] }
const url = 'https://example.com/app'
const target = { ...identity, ...item, entryUrl: url }
const ok = (value: unknown) => Response.json({ code: 200, data: value })
async function select(code = item.code) {
  mock.request.mockResolvedValueOnce(ok({ ...data, items: [{ ...item, code }] }))
  const { scope } = await refreshToolbox(true)
  return { scope, code, external: false }
}
beforeEach(async () => {
  vi.resetAllMocks()
  await refreshToolbox(false)
})
describe('toolbox OAuth session', () => {
  it('hides unavailable tools and never opens a stale address', async () => {
    const input = await select()
    const pending = Promise.withResolvers<Response>()
    mock.request.mockReturnValueOnce(pending.promise)
    const launch = openToolboxItem(input)
    mock.request.mockResolvedValueOnce(Response.json({ code: 10007 }))
    expect((await refreshToolbox(true)).items).toEqual([])
    pending.resolve(ok({ ...target, openMode: 'BROWSER' }))
    await expect(launch).rejects.toThrow()
    expect(mock.open).not.toHaveBeenCalled()
    await expect(readToolboxCover(input)).rejects.toThrow()
  })
  it('discards a slow directory after logout', async () => {
    const pending = Promise.withResolvers<Response>()
    mock.request.mockReturnValueOnce(pending.promise)
    const refresh = refreshToolbox(true)
    await refreshToolbox(false)
    pending.resolve(ok(data))
    await expect(refresh).rejects.toThrow()
  })
  it.each([url, 'http://intranet.test:8080/app?lang=zh#/home'])(
    'allows embedded navigation from %s',
    async (entryUrl) => {
      const input = await select()
      mock.request.mockResolvedValueOnce(ok({ ...target, entryUrl }))
      expect(await openToolboxItem(input)).toEqual({ name: item.name, url: entryUrl })
      expect(mock.open).not.toHaveBeenCalled()
      const login = 'https://identity.example.org/sign-in'
      expect(prepareToolView(item.code, { src: login }, {})).toBe(false)
      expect(prepareToolView(item.code, { src: entryUrl }, {})).toBe(true)
      const check = mock.before.mock.calls[0][0]
      const callback = vi.fn()
      for (const destination of [entryUrl, login, 'http://portal.example.net:8080/home', url, entryUrl]) {
        check({ resourceType: 'mainFrame', url: destination }, callback)
        expect(callback).toHaveBeenLastCalledWith({ cancel: false })
      }
      await refreshToolbox(false)
      check({ resourceType: 'mainFrame', url: login }, callback)
      expect(callback).toHaveBeenLastCalledWith({ cancel: true })
    }
  )
  it('opens browser targets only in main', async () => {
    const input = await select()
    mock.request.mockResolvedValueOnce(ok({ ...target, openMode: 'BROWSER' }))
    expect(await openToolboxItem(input)).toBeNull()
    expect(mock.open).toHaveBeenCalledExactlyOnceWith(url)
  })
  it('requires a validated launch and rejects unsafe navigation', async () => {
    const input = await select()
    expect(prepareToolView(item.code, { src: url }, {})).toBe(false)
    mock.request.mockResolvedValueOnce(ok(target))
    expect(await openToolboxItem(input)).toEqual({ name: item.name, url })
    const prefs = { preload: 'unused' }
    expect(prepareToolView(item.code, { src: url }, prefs)).toBe(true)
    expect(prefs).not.toHaveProperty('preload')
    expect(prefs).toMatchObject({ sandbox: true, contextIsolation: true, nodeIntegration: false })
    const check = mock.before.mock.calls[0][0]
    const callback = vi.fn()
    check({ resourceType: 'mainFrame', url }, callback)
    expect(callback).toHaveBeenLastCalledWith({ cancel: false })
    for (const destination of ['javascript:void(0)', 'file:///local', 'https://user:pass@example.org/', 'invalid']) {
      check({ resourceType: 'mainFrame', url: destination }, callback)
      expect(callback).toHaveBeenLastCalledWith({ cancel: true })
    }
    await refreshToolbox(false)
    expect(prepareToolView(item.code, { src: url }, {})).toBe(false)
  })
  it.each(['demo', 'skillhub'])('delivers every toolbox query ticket through %s', async (code) => {
    const input = await select(code)
    const ticket = 't'.repeat(43)
    let browserOpens = 0
    for (const [scheme, openMode] of [
      ['http', 'EMBEDDED'],
      ['http', 'BROWSER'],
      ['https', 'EMBEDDED'],
      ['https', 'BROWSER']
    ] as const) {
      const origin = `${scheme}://example.com`
      const callbackUrl = `${origin}/sso/cowork/callback?lang=zh`
      const destination = callbackUrl + '&cowork_ticket=' + ticket
      mock.request
        .mockResolvedValueOnce(
          ok({ ...target, code: input.code, entryUrl: `${origin}/app`, openMode, ticketRequired: true })
        )
        .mockResolvedValueOnce(
          ok({
            ...identity,
            appCode: input.code,
            entryCode: 'toolbox.' + input.code,
            openMode,
            callbackUrl,
            ticket,
            expiresIn: 60
          })
        )
      const launch = await openToolboxItem({ ...input, external: openMode === 'BROWSER' })
      if (openMode === 'BROWSER') {
        expect(launch).toBeNull()
        expect(mock.open).toHaveBeenLastCalledWith(destination)
        browserOpens += 1
      } else {
        expect(launch?.url).toMatch(/^about:blank#toolbox-/)
        const params = { src: launch!.url }
        expect(prepareToolView(input.code, params, {})).toBe(true)
        expect(params.src).toBe(destination)
        expect(prepareToolView(input.code, { src: launch!.url }, {})).toBe(false)
        expect(mock.open).toHaveBeenCalledTimes(browserOpens)
      }
    }
  })
})
