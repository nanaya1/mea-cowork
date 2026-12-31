import { createHash, randomUUID } from 'node:crypto'

import * as z from 'zod'

import { agentGlobalSkillService } from '@data/services/AgentGlobalSkillService'
import { mcpServerService } from '@data/services/McpServerService'
import { loggerService } from '@logger'
import { MAX_SKILL_SIZE } from '@main/ai/skills/skillArchive'
import { UpdateMcpServerSchema } from '@shared/data/api/schemas/mcpServers'
import { toolboxCode } from '@shared/ipc/schemas/enterprise'

import { engineerMcpReference } from './engineerMcpConnection'
import { orgStateStore } from './OrgStateStore'
import { requirePersonalResourceSession } from './personalAccountRuntime'
import { type PersonalConnector, PersonalResourceClient, personalConnectorType } from './PersonalResourceClient'
import { issueMcpToolboxTicket, parseToolboxUrl, ToolboxAccessError } from './ToolboxClient'

const logger = loggerService.withContext('PersonalResourceCatalog')
const mcpSourcePattern = /^cowork-resource:mcp:[a-f0-9]{64}:([1-9][0-9]*)$/
const engineerMcpSourcePattern = /^cowork-engineer:mcp:resource:[a-f0-9]{64}:([1-9][0-9]*)$/
const installRequests = new Map<string, Promise<void>>()
const connectorConfig = UpdateMcpServerSchema.pick({
  args: true,
  command: true,
  env: true,
  headers: true,
  longRunning: true,
  timeout: true,
  disabledTools: true
}).strip()
const coworkAuthConfig = z.strictObject({ toolboxCode, authorizationUrl: z.string() })

function sessionClient() {
  const session = requirePersonalResourceSession()
  const source = createHash('sha256').update(session.serverInstanceId).digest('hex')
  return {
    session,
    client: new PersonalResourceClient(session),
    userId: session.userId,
    assertCurrent: session.assertCurrent,
    key: (type: 'skill' | 'mcp', id: string | number) => ['cowork-resource', type, source, id].join(':')
  }
}

async function reportSkill(
  client: PersonalResourceClient,
  id: number,
  event: 'install' | 'exec',
  version: string,
  hash: string
) {
  try {
    await client.reportSkill(id, randomUUID().replaceAll('-', ''), event, version, hash)
  } catch {
    logger.warn('雪浪工匠技能生命周期上报失败', { event })
  }
}

async function withIcons<T, R>(items: T[], load: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = []
  for (let offset = 0; offset < items.length; offset += 8) {
    result.push(...(await Promise.all(items.slice(offset, offset + 8).map(load))))
  }
  return result
}

export async function listPersonalSkills() {
  const { client, key, assertCurrent } = sessionClient()
  const items = await client.listSkills()
  const installed = new Map(agentGlobalSkillService.listAll().map((item) => [item.sourceUrl, item]))
  const skills = await withIcons(items, async (item) => ({
    resourceId: String(item.id),
    installedVersion: installed.get(key('skill', item.id))?.version ?? undefined,
    slug: item.slug,
    name: item.displayName?.trim() || item.name || item.slug,
    description: item.description ?? '',
    version: item.version,
    contentHash: item.contentHash,
    downloadUrl: '',
    author: item.author,
    updateTime: item.updateTime,
    downloadCount: item.downloadCount,
    categories: item.categories ?? [],
    tags: item.tagItems ?? [],
    iconUrl: await client.readIcon(item.iconFileCode)
  }))
  assertCurrent()
  return {
    skills,
    installedSlugs: items.filter((item) => installed.has(key('skill', item.id))).map((item) => String(item.id))
  }
}

export function installPersonalSkill(id: string, expectedVersion?: string): Promise<void> {
  const { client, key, assertCurrent, userId } = sessionClient()
  const sourceKey = key('skill', id)
  const requestKey = userId + ':' + sourceKey
  const existing = installRequests.get(requestKey)
  if (existing) return existing

  const task = (async () => {
    const item = await client.getSkill(id)
    if (expectedVersion && expectedVersion !== item.version) throw new Error('技能版本已变化，请刷新目录后重试')
    const state = orgStateStore.get(sourceKey)
    if (
      state?.version === item.version &&
      state.contentHash === item.contentHash &&
      agentGlobalSkillService.getById(state.skillId)?.sourceUrl === sourceKey
    )
      return
    const { bytes } = await client.readFile(item.packageFileCode, MAX_SKILL_SIZE)
    // 摘要来自同一次受授权的详情查询，客户端只安装经过核对的文件。
    if (createHash('sha256').update(bytes).digest('hex') !== item.contentHash) {
      throw new Error('雪浪工匠技能包摘要校验失败')
    }

    const { skillService } = await import('@main/ai/skills/SkillService')
    const installed = await skillService.installCoworkSkill(
      bytes,
      sourceKey,
      {
        displayName: item.displayName?.trim() || item.name || item.slug,
        displayNameEn: '',
        description: item.description ?? '',
        descriptionEn: ''
      },
      assertCurrent,
      item.version
    )
    assertCurrent()
    orgStateStore.upsert(sourceKey, {
      skillId: installed.id,
      folderName: installed.folderName,
      version: item.version,
      contentHash: item.contentHash
    })
    await reportSkill(client, item.id, 'install', item.version, item.contentHash)
  })().finally(() => installRequests.delete(requestKey))
  installRequests.set(requestKey, task)
  return task
}

export async function reportPersonalSkillExecution(id: string) {
  const { client, key, assertCurrent } = sessionClient()
  const source = key('skill', id)
  const state = orgStateStore.get(source)
  if (!state || agentGlobalSkillService.getById(state.skillId)?.sourceUrl !== source) return
  const item = await client.getSkill(id)
  assertCurrent()
  await reportSkill(client, item.id, 'exec', state.version, state.contentHash)
}

export async function listPersonalConnectors() {
  const { client, key, session, assertCurrent } = sessionClient()
  const items = await client.listConnectors()
  const installed = new Set(mcpServerService.list({}).items.map((item) => item.reference))
  const supported = items.flatMap((item) => {
    const type = personalConnectorType(item.transportType)
    return type ? [{ item, type }] : []
  })
  // 列表只返回展示字段，完整连接参数留在主进程。
  const connectors = await withIcons(supported, async ({ item, type }) => {
    const currentSource = key('mcp', item.id)
    const previousSource = engineerMcpReference(session.serverInstanceId, item.id)
    const sourceReference =
      !installed.has(currentSource) && installed.has(previousSource) ? previousSource : currentSource
    return {
      resourceId: String(item.id),
      slug: item.slug,
      name: item.displayName?.trim() || item.name || item.slug,
      description: item.description ?? '',
      type,
      baseUrl: '',
      config: {},
      iconUrl: await client.readIcon(item.iconFileCode),
      sourceReference,
      installed: installed.has(sourceReference)
    }
  })
  assertCurrent()
  return { connectors }
}

function normalizeConnector(item: PersonalConnector) {
  const type = personalConnectorType(item.transportType)
  let config: unknown
  try {
    config = JSON.parse(item.configJson || '{}')
  } catch {
    throw new Error('雪浪工匠连接器配置不可用')
  }
  const parsed = connectorConfig.safeParse(config)
  if (!parsed.success || !type) throw new Error('雪浪工匠连接器配置不可用')

  let baseUrl: string | undefined
  if (type === 'stdio') {
    if (!parsed.data.command?.trim()) throw new Error('雪浪工匠连接器缺少命令')
  } else {
    const url = URL.parse(item.baseUrl ?? '')
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
      throw new Error('雪浪工匠连接器地址无效')
    }
    baseUrl = url.href
  }
  return { ...parsed.data, type, baseUrl }
}

export async function installPersonalConnector(id: string) {
  const { client, key, session, assertCurrent } = sessionClient()
  const item = await client.getConnector(id)
  const target = normalizeConnector(item)
  assertCurrent()
  const source = key('mcp', item.id)
  const localServers = mcpServerService.list({}).items
  const previousSource = engineerMcpReference(session.serverInstanceId, item.id)
  if (localServers.some((server) => server.reference === source || server.reference === previousSource)) return
  const displayName = item.displayName?.trim() || item.name || item.slug
  const name = localServers.some((server) => server.name === displayName)
    ? displayName + ' (雪浪工匠 ' + item.id + ')'
    : displayName

  // 安装只保存连接器。用户显式启用后，才允许连接目标或启动命令。
  mcpServerService.create({
    ...target,
    name,
    description: item.description ?? '',
    reference: source,
    tags: ['org'],
    installSource: 'manual',
    isActive: false,
    isTrusted: false
  })
}

async function readManagedConnector(source: string, signal?: AbortSignal) {
  const id = mcpSourcePattern.exec(source)?.[1] ?? engineerMcpSourcePattern.exec(source)?.[1]
  const { client, key, session } = sessionClient()
  if (!id || (source !== key('mcp', id) && source !== engineerMcpReference(session.serverInstanceId, Number(id)))) {
    throw new Error('雪浪工匠连接器不属于当前账号服务')
  }
  return { item: await client.getConnector(id, signal), session }
}

export async function assertPersonalConnectorAccess(source: string | undefined, signal?: AbortSignal) {
  if (!source || !(mcpSourcePattern.test(source) || engineerMcpSourcePattern.test(source))) return
  await readManagedConnector(source, signal)
}

export async function withManagedMcpTicket(
  source: string,
  baseUrl: string,
  authorizationUrl: URL,
  signal: AbortSignal,
  discoveredEndpoint?: string
): Promise<URL> {
  // 在浏览器授权发生时重新从服务端取登记，避免使用本地修改或已失效的配置。
  const { item, session } = await readManagedConnector(source, signal)
  const metadata: unknown = JSON.parse(item.configJson || '{}')
  if (!metadata || typeof metadata !== 'object' || !('coworkAuth' in metadata)) return authorizationUrl
  const config = coworkAuthConfig.safeParse(metadata.coworkAuth)
  if (!config.success) throw new Error('MCP Cowork 认证配置无效')
  const registered = parseToolboxUrl(config.data.authorizationUrl)
  const destination = parseToolboxUrl(authorizationUrl.href)
  const discovered = discoveredEndpoint === undefined ? destination : parseToolboxUrl(discoveredEndpoint)
  const transport = personalConnectorType(item.transportType)
  const resource = item.baseUrl == null ? null : parseToolboxUrl(item.baseUrl)
  // 授权路径由 OAuth 发现结果决定，Ticket 只发往已登记的协议、主机和端口。
  if (
    !registered ||
    config.data.authorizationUrl.includes('?') ||
    config.data.authorizationUrl.includes('#') ||
    !destination ||
    destination.hash ||
    destination.origin !== registered.origin ||
    discovered?.origin !== registered.origin ||
    [...destination.searchParams.keys()].some((key) => key.toLowerCase() === 'cowork_ticket') ||
    (transport !== 'sse' && transport !== 'streamableHttp') ||
    !resource ||
    resource.href !== URL.parse(baseUrl)?.href
  )
    throw new Error('MCP 资源或授权地址与 Cowork 登记不一致')

  signal.throwIfAborted()
  const binding = item.tenantId == null ? undefined : { resourceUrl: resource.href, authorizationUrl: registered.href }
  const ticket = await issueMcpToolboxTicket(session, config.data.toolboxCode, signal, binding).catch(
    (error: unknown) => {
      signal.throwIfAborted()
      if (error instanceof ToolboxAccessError) throw error
      // 响应解析异常可能包含原始票据内容，向连接器只返回固定错误信息。
      throw new Error('申请工具箱登录票据失败')
    }
  )
  signal.throwIfAborted()
  session.assertCurrent()
  destination.searchParams.set('cowork_ticket', ticket)
  return destination
}

export async function listAuthorizedPersonalSkillKeys(): Promise<Set<string>> {
  const { client, key } = sessionClient()
  return new Set((await client.listSkills()).map((item) => key('skill', item.id)))
}
