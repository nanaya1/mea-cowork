import { createHash } from 'node:crypto'

import * as z from 'zod'

import { toolboxCode, toolboxItem, toolboxMode } from '@shared/ipc/schemas/enterprise'

const base = '/api/v1/client/toolbox' as const
const limit = 2 * 1024 * 1024
const id = z.string().regex(/^[1-9]\d*$/)
const identity = z.object({ serverInstanceId: z.string().min(1), userId: id, tenantId: id })
const directory = identity.extend({ enabled: z.boolean(), items: z.array(toolboxItem) })
const launch = identity.extend({
  code: toolboxCode,
  name: z.string().trim().min(1),
  entryUrl: z.string(),
  openMode: toolboxMode,
  ticketRequired: z.boolean().optional()
})
const mcpBinding = z.object({ resourceUrl: z.string(), authorizationUrl: z.string() })
type McpBinding = z.infer<typeof mcpBinding>
const issuedTicket = identity.extend({
  appCode: toolboxCode,
  entryCode: z.string(),
  openMode: toolboxMode,
  callbackUrl: z.string(),
  ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  expiresIn: z.number().int().positive().max(60),
  mcpBinding: mcpBinding.optional()
})

export interface ToolboxSession {
  serverInstanceId: string
  userId: string
  request(path: `/api/v1/client/${string}`, signal: AbortSignal, json?: unknown): Promise<Response>
  assertCurrent(): void
}

function scopeOf(value: z.infer<typeof identity>) {
  return createHash('sha256')
    .update(JSON.stringify(identity.parse(value)))
    .digest('hex')
}

async function read(
  session: ToolboxSession,
  path: `/api/v1/client/${string}`,
  json?: unknown,
  requestSignal?: AbortSignal
) {
  const timeout = AbortSignal.timeout(15000)
  const signal = requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout
  const response = await (json === undefined ? session.request(path, signal) : session.request(path, signal, json))
  if (response.status === 401 || response.status === 403) throw new ToolboxAccessError(String(response.status))
  const body = await response.text()
  session.assertCurrent()
  // Preserve Java Long identifiers before conversion to JS numbers loses precision.
  const result = JSON.parse(body, (key, value, context?: { source?: string }) => {
    if ((key === 'userId' || key === 'tenantId') && typeof value === 'number')
      return context?.source ?? (Number.isSafeInteger(value) ? String(value) : null)
    return value
  })
  if (result?.code === 10007 || result?.code === 10008) throw new ToolboxAccessError(String(result.code))
  if (!response.ok || result?.code !== 200) throw new Error('Toolbox request failed')
  return result.data
}

export class ToolboxAccessError extends Error {}

export async function listTools(session: ToolboxSession, signal?: AbortSignal) {
  const data = directory.parse(await read(session, `${base}/list`, undefined, signal))
  const scope = scopeOf(data)
  const hasItems = data.items.length > 0
  if (
    data.serverInstanceId !== session.serverInstanceId ||
    data.userId !== session.userId ||
    data.enabled !== hasItems ||
    new Set(data.items.map((i) => i.code)).size !== data.items.length
  )
    throw new Error('Invalid toolbox directory')
  return {
    scope,
    items: data.items.map((item) => ({
      ...item,
      coverPath: item.coverPath === base + '/cover?code=' + item.code ? item.coverPath : null
    }))
  }
}

async function issueToolboxTicket(
  session: ToolboxSession,
  code: string,
  external: boolean,
  signal?: AbortSignal,
  binding?: McpBinding
) {
  const entryCode = 'toolbox.' + toolboxCode.parse(code)
  const request = {
    entryCode,
    ...(external ? { openMode: 'BROWSER' } : {}),
    ...(binding ? { mcpBinding: binding } : {})
  }
  const issued = issuedTicket.safeParse(await read(session, `${base}/ticket`, request, signal))
  if (!issued.success) throw new Error('Invalid toolbox login ticket')
  return issued.data
}

export async function issueMcpToolboxTicket(
  session: ToolboxSession,
  code: string,
  signal: AbortSignal,
  binding?: McpBinding
) {
  // 用已验权的工具箱目录绑定当前企业；授权浏览器地址由 MCP 目录提供。
  const { scope, items } = await listTools(session, signal)
  if (!items.some((item) => item.code === code)) throw new ToolboxAccessError('当前账号无权使用该工具箱条目')
  signal.throwIfAborted()
  const issued = await issueToolboxTicket(session, code, true, signal, binding)
  if (
    scopeOf(issued) !== scope ||
    issued.appCode !== code ||
    issued.entryCode !== 'toolbox.' + code ||
    issued.openMode !== 'BROWSER'
  )
    throw new ToolboxAccessError('工具箱票据与当前身份或工具不匹配')
  // 旧服务可能忽略新增参数，只有服务端明确核准完整绑定才交接企业 MCP 的票据。
  if (
    binding &&
    (issued.mcpBinding?.resourceUrl !== binding.resourceUrl ||
      issued.mcpBinding.authorizationUrl !== binding.authorizationUrl)
  )
    throw new ToolboxAccessError('工具箱服务未确认该 MCP 认证绑定')
  return issued.ticket
}

export async function launchTool(session: ToolboxSession, scope: string, code: string, external: boolean) {
  const data = launch.parse(
    await read(session, `${base}/launch?code=${toolboxCode.parse(code)}${external ? '&openMode=BROWSER' : ''}`)
  )
  if (data.code !== code || scopeOf(data) !== scope || (external && data.openMode !== 'BROWSER'))
    throw new Error('Invalid toolbox launch')
  const url = parseToolboxUrl(data.entryUrl)
  if (!url) throw new Error('Invalid toolbox URL')
  if (data.ticketRequired === true) {
    const entryCode = 'toolbox.' + data.code
    const issued = await issueToolboxTicket(session, code, external)
    const callback = parseToolboxUrl(issued.callbackUrl)
    // MEA:toolbox-product-cards 两种协议均可签发，回调须与已验权入口的协议、主机和端口一致。
    if (
      scopeOf(issued) !== scope ||
      issued.appCode !== data.code ||
      issued.entryCode !== entryCode ||
      issued.openMode !== data.openMode ||
      !callback ||
      callback.origin !== url.origin
    )
      throw new Error('Invalid toolbox login callback')
    if ([...callback.searchParams.keys()].some((key) => key.toLowerCase() === 'cowork_ticket'))
      throw new Error('Invalid toolbox login callback')
    const fragmentQuery = callback.hash.includes('?') ? callback.hash.slice(callback.hash.indexOf('?') + 1) : ''
    if ([...new URLSearchParams(fragmentQuery).keys()].some((key) => key.toLowerCase() === 'cowork_ticket'))
      throw new Error('Invalid toolbox login callback')
    // SPA 回调将 Ticket 放在片段路由的查询部分，普通回调仍使用 URL 查询参数。
    if (callback.hash) {
      const separator = callback.hash.includes('?') ? '&' : '?'
      callback.hash += separator + 'cowork_ticket=' + issued.ticket
    } else {
      callback.search = (callback.search ? callback.search + '&' : '?') + 'cowork_ticket=' + issued.ticket
    }
    return {
      name: data.name,
      url: callback.href,
      openMode: data.openMode,
      ticketExpiresAt: Date.now() + issued.expiresIn * 1000
    }
  }
  return { name: data.name, url: url.href, openMode: data.openMode }
}

export function parseToolboxUrl(value: string) {
  const url = URL.parse(value)
  if (!url || url.username || url.password || (url.protocol !== 'http:' && url.protocol !== 'https:')) return null
  return url
}

export async function toolCover(session: ToolboxSession, code: string) {
  const response = await session.request(`${base}/cover?code=${toolboxCode.parse(code)}`, AbortSignal.timeout(15000))
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (
    !response.ok ||
    !type ||
    !['image/png', 'image/jpeg', 'image/webp'].includes(type) ||
    !response.body ||
    Number(response.headers.get('content-length')) > limit
  ) {
    await response.body?.cancel()
    return null
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  session.assertCurrent()
  return size ? 'data:' + type + ';base64,' + Buffer.concat(chunks).toString('base64') : null
}
