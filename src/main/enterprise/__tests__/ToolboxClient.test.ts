import { describe, expect, it, vi } from 'vitest'

import { listTools, launchTool, toolCover, ToolboxAccessError } from '../ToolboxClient'

const identity = { serverInstanceId: 'test', userId: 42, tenantId: 10 }
const item = { code: 'demo', name: 'Demo', openMode: 'EMBEDDED', coverPath: '/api/v1/client/toolbox/cover?code=demo' }
const directory = { ...identity, enabled: true, items: [item] }
const target = { ...identity, ...item, entryUrl: 'https://example.com/app' }
const issued = {
  ...identity,
  appCode: item.code,
  entryCode: 'toolbox.demo',
  openMode: 'EMBEDDED',
  callbackUrl: 'https://example.com/sso/cowork/callback',
  ticket: 't'.repeat(43),
  expiresIn: 60
}
function session(...values: unknown[]) {
  return {
    serverInstanceId: 'test',
    userId: '42',
    assertCurrent: vi.fn(),
    request: vi.fn(async () => {
      const data = values.shift()
      return data instanceof Response ? data : Response.json({ code: 200, data })
    })
  }
}
describe('ToolboxClient', () => {
  it('preserves directory order and only accepts matching cover paths', async () => {
    const client = session({
      ...directory,
      items: [item, { ...item, code: 'another', coverPath: 'https://example.com' }]
    })
    expect((await listTools(client)).items).toEqual([item, { ...item, code: 'another', coverPath: null }])
    expect(client.request).toHaveBeenCalledWith('/api/v1/client/toolbox/list', expect.any(AbortSignal))
  })
  it.each(['EMBEDDED', 'BROWSER'] as const)('preserves tool code casing through %s launch', async (openMode) => {
    const product = { ...item, code: 'ToolBox-01', coverPath: '/api/v1/client/toolbox/cover?code=ToolBox-01' }
    const lowerCaseProduct = { ...item, code: 'toolbox-01', coverPath: null }
    const { scope, items } = await listTools(session({ ...directory, items: [lowerCaseProduct, product] }))
    expect(items).toEqual([lowerCaseProduct, product])

    const cover = session(new Response(new Uint8Array(3), { headers: { 'Content-Type': 'image/png' } }))
    await expect(toolCover(cover, product.code)).resolves.toBe('data:image/png;base64,AAAA')
    expect(cover.request).toHaveBeenCalledWith(product.coverPath, expect.any(AbortSignal))

    const external = openMode === 'BROWSER'
    const client = session(
      { ...target, code: product.code, openMode, ticketRequired: true },
      { ...issued, appCode: product.code, entryCode: 'toolbox.ToolBox-01', openMode }
    )
    await expect(launchTool(client, scope, product.code, external)).resolves.toMatchObject({
      openMode,
      url: issued.callbackUrl + '?cowork_ticket=' + issued.ticket
    })
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/api/v1/client/toolbox/launch?code=ToolBox-01' + (external ? '&openMode=BROWSER' : ''),
      expect.any(AbortSignal)
    )
    expect(client.request).toHaveBeenNthCalledWith(2, '/api/v1/client/toolbox/ticket', expect.any(AbortSignal), {
      entryCode: 'toolbox.ToolBox-01',
      ...(external ? { openMode: 'BROWSER' } : {})
    })
  })
  it('rejects another user and stale sessions', async () => {
    await expect(listTools(session({ ...directory, userId: 11 }))).rejects.toThrow()
    const stale = session(directory)
    stale.assertCurrent.mockImplementation(() => {
      throw new Error('stale')
    })
    await expect(listTools(stale)).rejects.toThrow('stale')
  })
  it('distinguishes adjacent Java Long identifiers', async () => {
    const response = (text: string) => new Response('{"code":200,"data":' + text + '}')
    const client = session(
      response('{"serverInstanceId":"test","userId":9007199254740993,"tenantId":10,"enabled":false,"items":[]}')
    )
    client.userId = '9007199254740992'
    await expect(listTools(client)).rejects.toThrow()
  })
  it('checks fresh launch mode, identity, code and URL', async () => {
    const { scope } = await listTools(session(directory))
    const browser = session({ ...target, openMode: 'BROWSER', entryUrl: 'http://example.com/' })
    expect((await launchTool(browser, scope, item.code, true)).openMode).toBe('BROWSER')
    expect(browser.request).toHaveBeenCalledWith(
      '/api/v1/client/toolbox/launch?code=demo&openMode=BROWSER',
      expect.any(AbortSignal)
    )
    for (const change of [
      { code: 'other' },
      { tenantId: 11 },
      { entryUrl: 'http://user:pass@example.com' },
      { entryUrl: 'file:///local' },
      { entryUrl: 'javascript:alert(1)' }
    ]) {
      await expect(launchTool(session({ ...target, ...change }), scope, item.code, false)).rejects.toThrow()
    }
    await expect(launchTool(session(target), scope, item.code, true)).rejects.toThrow()
  })
  it.each([false, undefined])('opens the entry directly when ticketRequired is %s', async (ticketRequired) => {
    const { scope } = await listTools(session(directory))
    const client = session({ ...target, ticketRequired, entryUrl: 'http://intranet.test/app' })
    await expect(launchTool(client, scope, item.code, false)).resolves.toMatchObject({
      url: 'http://intranet.test/app'
    })
    expect(client.request).toHaveBeenCalledExactlyOnceWith(
      '/api/v1/client/toolbox/launch?code=demo',
      expect.any(AbortSignal)
    )
  })
  it.each([
    ['http', false],
    ['http', true],
    ['https', false],
    ['https', true]
  ])('uses a fresh %s callback ticket when login is enabled (external=%s)', async (scheme, external) => {
    const { scope } = await listTools(session(directory))
    const openMode = external ? 'BROWSER' : 'EMBEDDED'
    const origin = `${scheme}://example.com:8443`
    const callbackUrl = `${origin}/sso/cowork/callback`
    const client = session(
      { ...target, entryUrl: `${origin}/app`, openMode, ticketRequired: true },
      { ...issued, openMode, callbackUrl }
    )
    await expect(launchTool(client, scope, item.code, external)).resolves.toMatchObject({
      name: item.name,
      openMode,
      url: callbackUrl + '?cowork_ticket=' + issued.ticket,
      ticketExpiresAt: expect.any(Number)
    })
    expect(client.request).toHaveBeenLastCalledWith(
      '/api/v1/client/toolbox/ticket',
      expect.any(AbortSignal),
      external ? { entryCode: 'toolbox.demo', openMode: 'BROWSER' } : { entryCode: 'toolbox.demo' }
    )
  })
  it('rejects invalid or denied tickets without opening the direct entry', async () => {
    const { scope } = await listTools(session(directory))
    const loginTarget = { ...target, ticketRequired: true }
    for (const response of [
      { ...issued, tenantId: 99 },
      { ...issued, openMode: 'BROWSER' },
      { ...issued, callbackUrl: 'http://example.com/sso/cowork/callback' },
      { ...issued, callbackUrl: 'https://other.test/sso/cowork/callback' },
      { ...issued, callbackUrl: issued.callbackUrl + '#/login?%63owork_ticket=old' },
      { ...issued, callbackUrl: issued.callbackUrl + '?%63owork_ticket=old' },
      { ...issued, ticket: 'invalid' },
      Response.json({ code: 10007 })
    ]) {
      await expect(launchTool(session(loginTarget, response), scope, item.code, false)).rejects.toThrow()
    }
    const mixedScheme = session({ ...loginTarget, entryUrl: 'http://example.com/app' }, issued)
    await expect(launchTool(mixedScheme, scope, item.code, false)).rejects.toThrow('Invalid toolbox login callback')
  })
  it.each(['demo', 'skillhub'])('appends query tickets for every tool (%s)', async (code) => {
    const currentDirectory = { ...directory, items: [{ ...item, code }] }
    const { scope } = await listTools(session(currentDirectory))
    for (const [scheme, external, query] of [
      ['http', false, ''],
      ['http', true, ''],
      ['http', false, '?lang=zh&label=a%20b'],
      ['http', true, '?lang=zh&label=a%20b'],
      ['https', false, ''],
      ['https', true, ''],
      ['https', false, '?lang=zh&label=a%20b'],
      ['https', true, '?lang=zh&label=a%20b']
    ] as const) {
      const openMode = external ? 'BROWSER' : 'EMBEDDED'
      const origin = `${scheme}://example.com`
      const callbackUrl = `${origin}/sso/cowork/callback${query}`
      const client = session(
        { ...target, code, entryUrl: `${origin}/app`, openMode, ticketRequired: true },
        { ...issued, appCode: code, entryCode: 'toolbox.' + code, openMode, callbackUrl }
      )
      await expect(launchTool(client, scope, code, external)).resolves.toMatchObject({
        openMode,
        url: callbackUrl + (query ? '&' : '?') + 'cowork_ticket=' + issued.ticket,
        ticketExpiresAt: expect.any(Number)
      })
    }
  })
  it.each(['demo', 'skillhub'])('appends a query ticket to a root callback (%s)', async (code) => {
    const currentDirectory = { ...directory, items: [{ ...item, code }] }
    const { scope } = await listTools(session(currentDirectory))
    const origin = 'http://10.88.40.124:8088'
    const client = session(
      { ...target, code, entryUrl: origin + '/app', ticketRequired: true },
      { ...issued, appCode: code, entryCode: 'toolbox.' + code, callbackUrl: origin }
    )
    await expect(launchTool(client, scope, code, false)).resolves.toMatchObject({
      url: origin + '/?cowork_ticket=' + issued.ticket,
      ticketExpiresAt: expect.any(Number)
    })
  })
  it.each([
    'http://example.com/sso/cowork/callback',
    'https://example.com:8443/sso/cowork/callback',
    'https://other.test/sso/cowork/callback',
    'https://user@example.com/sso/cowork/callback',
    issued.callbackUrl + '?%63owork_ticket=old'
  ])('rejects an unsafe toolbox callback (%s)', async (callbackUrl) => {
    const { scope } = await listTools(session(directory))
    const client = session(
      { ...target, code: 'skillhub', ticketRequired: true },
      { ...issued, appCode: 'skillhub', entryCode: 'toolbox.skillhub', callbackUrl }
    )
    await expect(launchTool(client, scope, 'skillhub', false)).rejects.toThrow('Invalid toolbox login callback')
  })
  it.each(['demo', 'skillhub'])('keeps SPA route fragments after the query ticket (%s)', async (code) => {
    const currentDirectory = { ...directory, items: [{ ...item, code }] }
    const { scope } = await listTools(session(currentDirectory))
    const origin = 'http://10.88.40.124:8088'
    const client = session(
      { ...target, code, entryUrl: origin + '/app', ticketRequired: true },
      {
        ...issued,
        appCode: code,
        entryCode: 'toolbox.' + code,
        callbackUrl: origin + '/?lang=zh#/login'
      }
    )
    await expect(launchTool(client, scope, code, false)).resolves.toMatchObject({
      url: origin + '/?lang=zh#/login?cowork_ticket=' + issued.ticket,
      ticketExpiresAt: expect.any(Number)
    })
  })
  it('handles denied access and image limits', async () => {
    await expect(listTools(session(Response.json({ code: 10007 })))).rejects.toThrow(ToolboxAccessError)
    const image = (size: number) => new Response(new Uint8Array(size), { headers: { 'Content-Type': 'image/png' } })
    expect(await toolCover(session(image(3)), item.code)).toBe('data:image/png;base64,AAAA')
    expect(await toolCover(session(image(2097153)), item.code)).toBeNull()
    expect(await toolCover(session({}), item.code)).toBeNull()
  })
})
