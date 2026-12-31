import * as z from 'zod'

import {
  EngineerDetailSchema,
  EngineerListResponseSchema,
  EngineerRecruitResultSchema,
  EngineerVersionCheckResponseSchema,
  type EngineerDetail,
  type EngineerListQuery,
  type EngineerListResponse,
  type EngineerRecruitResult,
  type EngineerVersionCheckResponse,
  type EngineerVersionIdentity
} from '@shared/data/types/officialEngineer'

import type { requirePersonalResourceSession } from './personalAccountRuntime'

const identifier = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const fileCode = z.string().regex(/^[a-f0-9]{32}$/i)
const facet = z.object({ code: z.string(), name: z.string() })
const resource = z.object({
  id: identifier,
  slug: z.string().min(1),
  name: z.string(),
  displayName: z.string().nullish(),
  description: z.string().nullish(),
  // Java 无图标时可返回空字符串，异常图标字段也回退默认图标。
  iconFileCode: fileCode.nullish().catch(null),
  status: z.string(),
  enabled: z.number()
})
const skill = resource.extend({
  version: z.string().min(1).max(30),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  packageFileCode: fileCode,
  author: z.string().nullish(),
  updateTime: z.string().nullish(),
  downloadCount: z.number().int().nonnegative().nullish(),
  categories: z.array(facet).nullish(),
  tagItems: z.array(facet).nullish()
})
const connector = resource.extend({
  tenantId: z.unknown().optional(),
  transportType: z.string(),
  baseUrl: z.string().nullish(),
  configJson: z.string().nullish()
})
const envelope = z.object({ code: z.number().int(), data: z.unknown(), msg: z.string().nullish() })
const skillPage = z.object({ items: z.array(skill), total: z.number().int().nonnegative() })

type ResourceSession = ReturnType<typeof requirePersonalResourceSession>
type ResourcePath = Parameters<ResourceSession['request']>[0]
export type PersonalSkill = z.infer<typeof skill>
export type PersonalConnector = z.infer<typeof connector>

const engineerPage = EngineerListResponseSchema

const isActive = (item: z.infer<typeof resource>) => item.enabled === 1 && item.status === 'active'

export type PersonalResourceErrorKind = 'auth' | 'rate_limit' | 'server' | 'network' | 'protocol'

export class PersonalResourceError extends Error {
  constructor(
    message: string,
    readonly kind: PersonalResourceErrorKind,
    readonly status?: number,
    readonly retryable = false,
    options?: ErrorOptions
  ) {
    super(message, options)
    this.name = 'PersonalResourceError'
  }
}

function requireId(id: string): number {
  const number = identifier.parse(Number(id))
  if (String(number) !== id) throw new Error('资源编号无效')
  return number
}

function validatePageValue(value: number | undefined, name: 'page' | 'pageSize', max: number) {
  if (value === undefined) return
  if (!Number.isInteger(value) || value < 1 || value > max) throw new Error(`${name} 参数无效`)
}

async function verifyResponse(response: Response): Promise<void> {
  if (response.ok) return

  let remoteMessage: string | undefined
  try {
    const body = await response.clone().json()
    if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') {
      remoteMessage = body.message.trim() || undefined
    }
  } catch {
    // 非 JSON 错误响应仍按 HTTP 状态处理。
  }
  if (response.status === 401 || response.status === 403) {
    throw new PersonalResourceError('当前 OAuth 授权已失效，请重新登录雪浪工匠后重试', 'auth', response.status)
  }
  if (response.status === 408 || response.status === 429) {
    throw new PersonalResourceError(
      remoteMessage || '雪浪工匠请求过于频繁或已超时，请稍后重试',
      'rate_limit',
      response.status,
      true
    )
  }
  if (response.status >= 500) {
    throw new PersonalResourceError(
      remoteMessage || '雪浪工匠服务暂时不可用，请稍后重试',
      'server',
      response.status,
      true
    )
  }
  throw new PersonalResourceError(
    remoteMessage || `雪浪工匠资源请求失败（HTTP ${response.status}）`,
    'protocol',
    response.status
  )
}

function unpack(value: unknown): unknown {
  const result = envelope.safeParse(value)
  if (!result.success) throw new PersonalResourceError('雪浪工匠资源响应格式无效', 'protocol')
  if (result.data.code !== 200) {
    // 保留业务错误文案，同时让 IPC 按协议错误处理。
    throw new PersonalResourceError(result.data.msg || `雪浪工匠资源请求失败（${result.data.code}）`, 'protocol')
  }
  return result.data.data
}

export function personalConnectorType(type: string): 'stdio' | 'sse' | 'streamableHttp' | undefined {
  if (type === 'streamable_http') return 'streamableHttp'
  return type === 'stdio' || type === 'sse' ? type : undefined
}

/** 解析 Java 客户端契约，凭据由个人账号会话独立处理。 */
export class PersonalResourceClient {
  constructor(private readonly session: ResourceSession) {}

  private async json(path: ResourcePath, body?: unknown, signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(30_000)
    try {
      const response = await this.session.request(path, signal ? AbortSignal.any([timeout, signal]) : timeout, body)
      await verifyResponse(response)
      const result = unpack(
        await response.json().catch(() => {
          throw new PersonalResourceError('雪浪工匠资源响应格式无效', 'protocol')
        })
      )
      this.session.assertCurrent()
      return result
    } catch (error) {
      if (error instanceof PersonalResourceError) throw error
      if (timeout.aborted)
        throw new PersonalResourceError('雪浪工匠请求超时，请稍后重试', 'network', undefined, true, { cause: error })
      if (error instanceof Error && error.name === 'AbortError') throw error
      throw new PersonalResourceError('无法连接雪浪工匠，请检查网络后重试', 'network', undefined, true, {
        cause: error
      })
    }
  }

  async listSkills(): Promise<PersonalSkill[]> {
    const items = new Map<number, PersonalSkill>()
    const pageSize = 100
    // 完整分页成功才提交目录，重复记录说明分页期间目录已变化。
    for (let page = 1; ; page++) {
      const result = skillPage.parse(await this.json(`/api/v1/client/skill/page?page=${page}&pageSize=${pageSize}`))
      for (const item of result.items) {
        if (items.has(item.id)) throw new Error('技能目录已变化，请刷新后重试')
        items.set(item.id, item)
      }
      if (page * pageSize >= result.total) return [...items.values()].filter(isActive)
      if (result.items.length === 0) throw new Error('技能目录分页不完整')
    }
  }

  async getSkill(id: string, signal?: AbortSignal) {
    const resourceId = requireId(id)
    const item = skill.parse(await this.json(`/api/v1/client/skill/detail?id=${resourceId}`, undefined, signal))
    if (!isActive(item) || item.id !== resourceId) throw new Error('技能不可用')
    return item
  }

  async listConnectors(): Promise<PersonalConnector[]> {
    const items = z.array(connector).parse(await this.json('/api/v1/client/mcp/list'))
    return items.filter(isActive)
  }

  async getConnector(id: string, signal?: AbortSignal) {
    const resourceId = requireId(id)
    const item = connector.parse(await this.json(`/api/v1/client/mcp/detail?id=${resourceId}`, undefined, signal))
    if (!isActive(item) || item.id !== resourceId) throw new Error('连接器不可用')
    return item
  }

  async readFile(code: string, maxBytes: number) {
    const response = await this.session.request(
      `/api/v1/client/file/view/${fileCode.parse(code)}`,
      AbortSignal.timeout(60_000)
    )
    await verifyResponse(response)
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
    const reader = response.body?.getReader()
    if (!reader) throw new Error('雪浪工匠资源文件为空')

    const chunks: Uint8Array[] = []
    let size = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > maxBytes) {
          await reader.cancel()
          throw new Error('雪浪工匠资源文件超出大小限制')
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
    this.session.assertCurrent()
    const bytes = Buffer.concat(chunks, size)
    if (contentType === 'application/json' || contentType.endsWith('+json')) {
      let value: unknown
      try {
        value = JSON.parse(bytes.toString('utf8'))
      } catch {
        throw new Error('雪浪工匠文件响应格式无效')
      }
      unpack(value)
      throw new Error('雪浪工匠未返回文件内容')
    }
    return { bytes, contentType }
  }

  async readIcon(code: string | null | undefined) {
    if (!code) return null
    try {
      const { bytes, contentType } = await this.readFile(code, 2 * 1024 * 1024)
      const valid =
        (contentType === 'image/png' && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') ||
        (contentType === 'image/jpeg' && bytes.subarray(0, 3).toString('hex') === 'ffd8ff') ||
        (contentType === 'image/gif' && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) ||
        (contentType === 'image/webp' &&
          bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
          bytes.subarray(8, 12).toString('ascii') === 'WEBP')
      return valid ? 'data:' + contentType + ';base64,' + bytes.toString('base64') : null
    } catch {
      return null
    }
  }

  async reportSkill(id: number, eventId: string, event: 'install' | 'exec', version: string, contentHash: string) {
    await this.json('/api/v1/client/skill/lifecycle/report', { id, eventId, event, version, contentHash })
  }

  async listEngineers(query: EngineerListQuery = {}): Promise<EngineerListResponse> {
    validatePageValue(query.page, 'page', 10_000)
    validatePageValue(query.pageSize, 'pageSize', 100)
    const params = new URLSearchParams()
    if (query.keyword?.trim()) params.set('keyword', query.keyword.trim())
    if (query.sort) params.set('sort', query.sort)
    if (query.page) params.set('page', String(query.page))
    if (query.pageSize) params.set('pageSize', String(query.pageSize))
    const suffix = params.toString()
    return engineerPage.parse(await this.json(`/api/v1/client/engineer/page${suffix ? '?' + suffix : ''}`))
  }

  async getEngineer(id: number, signal?: AbortSignal): Promise<EngineerDetail> {
    return EngineerDetailSchema.parse(
      await this.json(`/api/v1/client/engineer/detail?id=${encodeURIComponent(String(id))}`, undefined, signal)
    )
  }

  async recruitEngineer(command: {
    id: number
    version: string
    contentHash?: string
  }): Promise<EngineerRecruitResult> {
    return EngineerRecruitResultSchema.parse(await this.json('/api/v1/client/engineer/recruit', command))
  }

  async checkEngineerVersions(versions: EngineerVersionIdentity[]): Promise<EngineerVersionCheckResponse> {
    return EngineerVersionCheckResponseSchema.parse(
      await this.json('/api/v1/client/engineer/version/check', { versions })
    )
  }

  async updateEngineer(command: {
    id: number
    version: string
    contentHash: string
    targetVersion: string
    targetContentHash: string
    purpose?: 'update' | 'repair'
  }): Promise<EngineerRecruitResult> {
    return EngineerRecruitResultSchema.parse(await this.json('/api/v1/client/engineer/version/update', command))
  }
}
