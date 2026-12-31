import { createServer, type ServerResponse } from 'node:http'
import type { Socket } from 'node:net'

import { Client } from '@modelcontextprotocol/client'
import { MockMainCacheServiceUtils } from '@test-mocks/main/CacheService'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { application } from '@application'
import { BaseService } from '@main/core/lifecycle'
import type { McpServer } from '@shared/data/types/mcpServer'

vi.mock('@main/core/window/dataSpaceSession', () => ({
  fetchFromDataSpace: (url: string, init: RequestInit) => fetch(url, init)
}))
vi.mock('open', () => ({ default: vi.fn() }))
const { servers } = vi.hoisted(() => ({ servers: new Map<string, McpServer>() }))
vi.mock('@data/services/McpServerService', () => ({
  mcpServerService: { getById: (id: string) => servers.get(id) }
}))

const { McpRuntimeService } = await import('../McpRuntimeService')

async function localServer({ holdInitialize = false } = {}) {
  const sockets = new Set<Socket>()
  const requests: string[] = []
  const authorization: Array<string | undefined> = []
  const streams = new Map<string, ServerResponse>()
  const messages: Array<{ id?: number; method: string; params?: { name?: string; arguments?: { text?: string } } }> = []
  const pendingReplies: Array<() => void> = []
  const reply = (id: number | undefined, result: unknown) => {
    streams.get('/normal')!.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`)
  }
  const server = createServer(async (req, res) => {
    const path = req.url!
    requests.push(path)
    authorization.push(req.headers.authorization)
    streams.set(path, res)
    if (path === '/token') {
      res
        .writeHead(200, { 'content-type': 'application/json', Connection: 'close' })
        .end(JSON.stringify({ access_token: 'synthetic-refreshed', token_type: 'Bearer' }))
      return
    }
    if (path.startsWith('/.well-known/')) {
      res.writeHead(404, { Connection: 'close' }).end()
      return
    }
    if (path === '/headers' || path === '/http') return
    if (path === '/unauthorized') {
      res.writeHead(401).end()
      return
    }
    if (req.method === 'POST') {
      let body = ''
      for await (const chunk of req) body += chunk
      const message = JSON.parse(body) as (typeof messages)[number]
      messages.push(message)
      res.writeHead(202, { Connection: 'close' }).end()
      if (message.method === 'server/discover') {
        // A 2025 server answers the SDK 2 discovery probe with MethodNotFound.
        const error = { code: -32601, message: 'Method not found' }
        streams
          .get('/normal')
          ?.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, error })}\n\n`)
      } else if (message.method === 'initialize') {
        const initialize = () =>
          reply(message.id, {
            protocolVersion: '2025-03-26',
            capabilities: { tools: {} },
            serverInfo: { name: 'local', version: '1' }
          })
        if (holdInitialize) pendingReplies.push(initialize)
        else initialize()
      } else if (message.method === 'tools/list') {
        reply(message.id, {
          tools: [{ name: 'echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }]
        })
      } else if (message.method === 'tools/call' && message.params?.name === 'echo') {
        reply(message.id, { content: [{ type: 'text', text: message.params.arguments?.text ?? '' }] })
      } else if (message.method === 'ping') {
        reply(message.id, {})
      }
      return
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.flushHeaders()
    if (path === '/normal') res.write('event: endpoint\ndata: /messages\n\n')
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as { port: number }
  return {
    url: (path: string) => new URL(`http://127.0.0.1:${address.port}${path}`),
    requests,
    sockets,
    streams,
    messages,
    pendingReplies,
    authorization,
    close: async () => {
      for (const socket of sockets) socket.destroy()
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
    }
  }
}

// Node fetch 的空闲连接可能延后关闭；期限只判失败，不代替原始 Promise settle。
vi.setConfig({ testTimeout: 15_000 })
const cleanups: Array<() => Promise<unknown>> = []
beforeEach(() => {
  BaseService.resetInstances()
  servers.clear()
  MockMainCacheServiceUtils.resetMocks()
})
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
  cleanups.length = 0
  vi.restoreAllMocks()
})

// 捕获真实 start/connect 永不 settle、仅关闭 socket 却假报 stop 成功的缺陷。
function runtimeFor(server: Awaited<ReturnType<typeof localServer>>, path = '/normal') {
  const config = {
    id: 'local-runtime',
    name: 'local-runtime',
    isActive: true,
    type: 'sse',
    baseUrl: server.url(path).href,
    headers: { Authorization: 'Bearer test-only' }
  } as McpServer
  servers.set(config.id, config)
  const runtime = new McpRuntimeService()
  cleanups.push(() => (runtime as any).onStop())
  return { runtime, config }
}

function expectEmptyRuntime(runtime: InstanceType<typeof McpRuntimeService>) {
  for (const key of [
    'connections',
    'pendingConnections',
    'pendingConnectionControllers',
    'pendingProbes',
    'activeToolCalls'
  ]) {
    expect((runtime as any)[key].size, key).toBe(0)
  }
}

// 捕获工具取消只释放外层等待、旧连接阻塞下一 runtime 或停止后复活连接的缺陷。
it('长工具调用在重复 stop 时真实拒绝，清空 socket；新 runtime 可重新列举并调用', async () => {
  const server = await localServer()
  cleanups.push(server.close)
  const { runtime, config } = runtimeFor(server)
  const outcome = runtime.callTool({ serverId: config.id, name: 'hold', args: {}, callId: 'long-call' }).then(
    () => 'unexpected success',
    (error: Error) => error
  )
  await vi.waitFor(() => expect(server.messages.some((message) => message.method === 'tools/call')).toBe(true))
  await Promise.all([(runtime as any).onStop(), (runtime as any).onStop()])
  expect(await outcome).toMatchObject({ name: 'SdkError', code: 'REQUEST_TIMEOUT' })
  expect(((await outcome) as Error).message).toContain('AbortError')
  await vi.waitFor(() => expect(server.sockets.size).toBe(0), { timeout: 6_000 })
  expectEmptyRuntime(runtime)
  const requestsAfterStop = server.requests.length
  await expect(runtime.listTools(config.id)).rejects.toThrow('stopping')
  expect(server.requests).toHaveLength(requestsAfterStop)

  BaseService.resetInstances()
  const { runtime: next } = runtimeFor(server)
  expect((await next.listTools(config.id)).map((tool) => tool.name)).toEqual(['echo'])
  expect(await next.callTool({ serverId: config.id, name: 'echo', args: { text: 'fresh-runtime' } })).toEqual({
    content: [{ type: 'text', text: 'fresh-runtime' }]
  })
  expect(server.requests.filter((path) => path === '/normal')).toHaveLength(2)
  await (next as any).onStop()
  await vi.waitFor(() => expect(server.sockets.size).toBe(0), { timeout: 6_000 })
  expectEmptyRuntime(next)
})

it.each(['endpoint', 'initialize'] as const)('%s 成功事件与 stop 同轮竞争，不得迟到缓存或重连', async (stage) => {
  const server = await localServer({ holdInitialize: true })
  cleanups.push(server.close)
  const { runtime, config } = runtimeFor(server, stage === 'endpoint' ? '/events' : '/normal')
  const operation = vi.fn(async () => 'unexpected success')
  const outcome = runtime
    .listTools(config.id)
    .then(operation)
    .then(
      (value) => value,
      (error: Error) => error
    )
  if (stage === 'endpoint') {
    await vi.waitFor(() => expect(server.streams.has('/events')).toBe(true))
    server.streams.get('/events')!.write('event: endpoint\ndata: /messages\n\n')
  } else {
    await vi.waitFor(() => expect(server.pendingReplies).toHaveLength(1))
    server.pendingReplies[0]()
  }
  await (runtime as any).onStop()
  expect(await outcome).toMatchObject({ name: 'AbortError' })
  expect(operation).not.toHaveBeenCalled()
  await vi.waitFor(() => expect(server.sockets.size).toBe(0), { timeout: 6_000 })
  expectEmptyRuntime(runtime)
  expect(application.get('CacheService').getShared(`mcp.status.${config.id}`)).toMatchObject({ state: 'connecting' })
  expect(server.requests.filter((path) => path === '/events' || path === '/normal')).toHaveLength(1)
})

it('SDK connect 已成功但 runtime 续体尚未执行时 stop，不得缓存成功连接', async () => {
  const server = await localServer()
  cleanups.push(server.close)
  const { runtime, config } = runtimeFor(server)
  const original = Client.prototype.connect
  let stopping: Promise<void> | undefined
  vi.spyOn(Client.prototype, 'connect').mockImplementation(async function (this: Client, ...args) {
    await original.apply(this, args)
    stopping = (runtime as any).onStop()
  })
  const operation = vi.fn(async () => 'unexpected success')
  await expect(runtime.listTools(config.id).then(operation)).rejects.toMatchObject({ name: 'AbortError' })
  expect(stopping).toBeDefined()
  await stopping
  expect(operation).not.toHaveBeenCalled()
  await vi.waitFor(() => expect(server.sockets.size).toBe(0), { timeout: 6_000 })
  expectEmptyRuntime(runtime)
  expect(application.get('CacheService').getShared(`mcp.status.${config.id}`)).toMatchObject({ state: 'connecting' })
  expect(server.requests.filter((path) => path === '/normal')).toHaveLength(1)
})

it('2 SSE + HTTP 同时挂起时 stop 完成，所有原始 connect 拒绝且 socket 全关闭', async () => {
  const server = await localServer()
  cleanups.push(server.close)
  const service = new McpRuntimeService()
  const outcomes = ['/headers', '/events', '/http'].map((path, index) => {
    const config = {
      id: `real-${index}`,
      name: `real-${index}`,
      isActive: true,
      type: index === 2 ? 'streamableHttp' : 'sse',
      baseUrl: server.url(path).href,
      headers: { Authorization: 'Bearer test-only' }
    } as McpServer
    servers.set(config.id, config)
    return service
      .listTools(config.id)
      .then(() => 'success')
      .then(
        (value) => value,
        (error: Error) => error
      )
  })
  await vi.waitFor(() => expect(server.requests).toHaveLength(3))
  await (service as any).onStop()
  for (const outcome of await Promise.all(outcomes)) expect(outcome).toMatchObject({ name: 'AbortError' })
  await vi.waitFor(() => expect(server.sockets.size).toBe(0), { timeout: 6_000 })
  expect((service as any).pendingConnections.size).toBe(0)
  expect((service as any).pendingConnectionControllers.size).toBe(0)
  expect((service as any).connections.size).toBe(0)
  expect(server.requests).toHaveLength(3)
})
