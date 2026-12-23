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
  it.each([false, true])('uses a fresh callback ticket when login is enabled (external=%s)', async (external) => {
    const { scope } = await listTools(session(directory))
    const openMode = external ? 'BROWSER' : 'EMBEDDED'
    const client = session({ ...target, openMode, ticketRequired: true }, { ...issued, openMode })
    await expect(launchTool(client, scope, item.code, external)).resolves.toEqual({
      name: item.name,
      openMode,
      url: issued.callbackUrl + '#cowork_ticket=' + issued.ticket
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
      { ...issued, callbackUrl: 'https://other.test/sso/cowork/callback' },
      { ...issued, callbackUrl: issued.callbackUrl + '?next=/' },
      { ...issued, ticket: 'invalid' },
      Response.json({ code: 10007 })
    ]) {
      await expect(launchTool(session(loginTarget, response), scope, item.code, false)).rejects.toThrow()
    }
    const insecure = session({ ...loginTarget, entryUrl: 'http://intranet.test/app' })
    await expect(launchTool(insecure, scope, item.code, false)).rejects.toThrow('Invalid toolbox login origin')
  })
  it('handles denied access and image limits', async () => {
    await expect(listTools(session(Response.json({ code: 10007 })))).rejects.toThrow(ToolboxAccessError)
    const image = (size: number) => new Response(new Uint8Array(size), { headers: { 'Content-Type': 'image/png' } })
    expect(await toolCover(session(image(3)), item.code)).toBe('data:image/png;base64,AAAA')
    expect(await toolCover(session(image(2097153)), item.code)).toBeNull()
    expect(await toolCover(session({}), item.code)).toBeNull()
  })
})
