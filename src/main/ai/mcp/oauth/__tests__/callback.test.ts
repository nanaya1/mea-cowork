import type { AddressInfo } from 'node:net'

import { UnauthorizedError } from '@modelcontextprotocol/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CallBackServer } from '../callback'

describe('shared MCP OAuth callback listener', () => {
  const sessions: CallBackServer[] = []
  function register(state: string, signal?: AbortSignal, port = 0) {
    const session = new CallBackServer({ port, path: '/oauth/callback', state, signal })
    sessions.push(session)
    return session
  }

  async function send(session: CallBackServer, query: string, path = '/oauth/callback') {
    const { port } = (await session.getServer).address() as AddressInfo
    const response = await fetch(`http://127.0.0.1:${port}${path}?${query}`)
    await response.text()
    return response.status
  }

  afterEach(async () => {
    vi.useRealTimers()
    await Promise.all(sessions.splice(0).map((session) => session.close()))
  })

  it('routes out-of-order callbacks, including one before its waiter, retaining issuer and errors', async () => {
    const a = register('a')
    const b = register('b')
    const listener = await a.getServer
    expect(await b.getServer).toBe(listener)
    const first = a.waitForAuthCallback()
    expect(await send(a, 'state=b&code=second&iss=https%3A%2F%2Fissuer')).toBe(200)
    expect(await send(a, 'state=b&code=replay')).toBe(400)
    expect(Object.fromEntries(await b.waitForAuthCallback())).toEqual({
      state: 'b',
      code: 'second',
      iss: 'https://issuer'
    })
    expect(listener.listening).toBe(true)
    expect(await send(a, 'state=a&error=access_denied')).toBe(200)
    expect((await first).get('error')).toBe('access_denied')
    expect(listener.listening).toBe(false)
  })

  it('rejects ambiguous, unknown and malformed callbacks without consuming a valid session', async () => {
    const a = register('a')
    expect(() => register('a')).toThrow(/Duplicate/)
    for (const query of [
      'code=x',
      'state=unknown&code=x',
      'state=a&state=b&code=x',
      'state=a',
      'state=a&code=x&error=y'
    ]) {
      expect(await send(a, query)).toBe(400)
    }
    expect(await send(a, 'state=a&code=x', '/oauth/callback-extra')).toBe(400)
    expect(await send(a, 'state=a&code=ok')).toBe(200)
    expect((await a.waitForAuthCallback()).get('code')).toBe('ok')
  })

  it.each(['cancel', 'timeout', 'deadline'])('isolates %s from other authorizations', async (source) => {
    const controller = new AbortController()
    const a = register('a', controller.signal)
    const b = register('b')
    await b.getServer
    vi.useFakeTimers()
    const waiting = a.waitForAuthCallback(1000)
    const assertion =
      source === 'cancel'
        ? expect(waiting).rejects.toThrow('request cancelled')
        : expect(waiting).rejects.toBeInstanceOf(UnauthorizedError)
    if (source === 'timeout') await vi.advanceTimersByTimeAsync(1000)
    else
      controller.abort(
        source === 'cancel' ? new Error('request cancelled') : new DOMException('timeout', 'TimeoutError')
      )
    await assertion
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
    expect(await send(b, 'state=a&code=late')).toBe(400)
    expect(await send(b, 'state=b&code=ok')).toBe(200)
    expect((await b.waitForAuthCallback()).get('code')).toBe('ok')
  })

  it('releases the port for another flow after cancellation before waiting', async () => {
    const controller = new AbortController()
    const a = register('a', controller.signal)
    const listener = await a.getServer
    const { port } = listener.address() as AddressInfo
    controller.abort()
    await expect(a.waitForAuthCallback()).rejects.toThrow()
    const next = register('next', undefined, port)
    expect(await send(next, 'state=next&code=ok')).toBe(200)
  })

  it('cleans up failed listeners so later attempts can retry', async () => {
    const failed = register('a', undefined, 99999)
    await expect(failed.getServer).rejects.toThrow()
    await expect(failed.close()).resolves.toBeUndefined()
  })
})
