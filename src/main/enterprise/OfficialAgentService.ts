import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import * as path from 'node:path'

import { omit } from 'es-toolkit'

import { application } from '@application'
import { notifyDataApiDataChange } from '@data/dataApiDataChange'
import { agentGlobalSkillService } from '@data/services/AgentGlobalSkillService'
import { agentService } from '@data/services/AgentService'
import { mcpServerService } from '@data/services/McpServerService'
import { modelService } from '@data/services/ModelService'
import { loggerService } from '@logger'
import { MAX_SKILL_SIZE } from '@main/ai/skills/skillArchive'
import { skillService } from '@main/ai/skills/SkillService'
import { UpdateMcpServerSchema } from '@shared/data/api/schemas/mcpServers'
import {
  EngineerDetailSchema,
  EngineerRecruitResultSchema,
  EngineerVersionCheckResponseSchema,
  type EngineerDetail,
  type EngineerListQuery,
  type EngineerListResponse,
  type EngineerLocalProfile,
  type EngineerRecruitResult,
  type EngineerSnapshot,
  type EngineerUpdateCommand,
  type EngineerVersionCheckResponse,
  type EngineerVersionIdentity
} from '@shared/data/types/officialEngineer'

import { syncEngineerMcp } from './engineerMcpConnection'
import { engineerStateStore } from './EngineerStateStore'
import {
  isOfficialEngineerMockEnabled,
  mockEngineerDetail,
  mockEngineerList,
  mockEngineerRecruit,
  mockEngineerSnapshotForLocal,
  mockEngineerUpdate,
  mockEngineerVersionCheck
} from './OfficialEngineerMock'
import { requirePersonalResourceSession } from './personalAccountRuntime'
import { PersonalResourceClient, personalConnectorType } from './PersonalResourceClient'

const logger = loggerService.withContext('OfficialAgentService')
let mockAcceptanceFixturesSeeded = false
const connectorConfig = UpdateMcpServerSchema.pick({
  args: true,
  command: true,
  env: true,
  headers: true,
  longRunning: true,
  timeout: true,
  disabledTools: true
}).strip()

function buildClient() {
  const session = requirePersonalResourceSession()
  return { client: new PersonalResourceClient(session), session }
}

function resolveModel() {
  const model = modelService.list({ enabled: true })[0]
  if (!model?.id && isOfficialEngineerMockEnabled()) return 'mock::engineer'
  if (!model?.id) throw new Error('请先配置一个可用模型，再招募工程师')
  return model.id
}

function displayName(item: { displayName?: string | null; name?: string; slug?: string }): string {
  return item.displayName?.trim() || item.name?.trim() || item.slug || '工程师'
}

function officialSkillSourceKey(skillId: number): string {
  return `cowork-engineer:skill:${skillId}`
}

function officialSkillFolderName(skillId: number): string {
  return `cowork-${createHash('sha256').update(officialSkillSourceKey(skillId)).digest('hex').slice(0, 32)}`
}

function normalizeConnector(item: EngineerDetail['connectors'][number]) {
  const type = personalConnectorType(item.transportType ?? '')
  if (!type) throw new Error(`工程师连接器 ${displayName(item)} 的传输类型暂不支持`)
  let config: unknown
  try {
    config = JSON.parse(item.configJson || '{}')
  } catch {
    throw new Error(`工程师连接器 ${displayName(item)} 的配置不可用`)
  }
  const parsed = connectorConfig.safeParse(config)
  if (!parsed.success) throw new Error(`工程师连接器 ${displayName(item)} 的配置不可用`)

  if (type === 'stdio' && !parsed.data.command?.trim()) {
    throw new Error(`工程师连接器 ${displayName(item)} 缺少命令`)
  }
  let baseUrl: string | undefined
  if (type !== 'stdio') {
    const url = URL.parse(item.baseUrl ?? '')
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
      throw new Error(`工程师连接器 ${displayName(item)} 的地址无效`)
    }
    baseUrl = url.href
  }
  return { ...parsed.data, type, baseUrl }
}

async function installSkill(
  client: PersonalResourceClient,
  session: ReturnType<typeof requirePersonalResourceSession>,
  skill: EngineerDetail['skills'][number],
  replacing?: Awaited<ReturnType<typeof skillService.installCoworkSkill>>,
  expectedVersion?: string
) {
  // 工程师快照只绑定资源ID，包和摘要必须取自同一次技能详情
  let descriptor = await client.getSkill(String(skill.id))
  if (expectedVersion && descriptor.version !== expectedVersion) throw new Error('技能版本已变化，请刷新后重试')
  let bytes: Awaited<ReturnType<PersonalResourceClient['readFile']>>['bytes']
  try {
    bytes = (await client.readFile(descriptor.packageFileCode, MAX_SKILL_SIZE)).bytes
  } catch (error) {
    session.assertCurrent()
    const refreshed = await client.getSkill(String(skill.id))
    if (refreshed.packageFileCode === descriptor.packageFileCode || expectedVersion) throw error
    descriptor = refreshed
    bytes = (await client.readFile(descriptor.packageFileCode, MAX_SKILL_SIZE)).bytes
  }
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (hash !== descriptor.contentHash.toLowerCase()) throw new Error(`Skill ${displayName(skill)} 摘要校验失败`)
  const sourceKey = replacing?.sourceUrl ?? personalSkillSourceKey(session.serverInstanceId, skill.id)
  const installed = await skillService.installCoworkSkill(
    bytes,
    sourceKey,
    {
      displayName: displayName(skill),
      displayNameEn: '',
      description: skill.description ?? '',
      descriptionEn: ''
    },
    session.assertCurrent,
    descriptor.version,
    replacing
  )
  return installed
}

function personalSkillSourceKey(serverInstanceId: string, id: number) {
  const scope = createHash('sha256').update(serverInstanceId).digest('hex')
  return `cowork-resource:skill:${scope}:${id}`
}

const pendingSkills = new Map<string, Promise<Awaited<ReturnType<typeof installSkill>>>>()

async function ensureSkill(
  client: PersonalResourceClient,
  session: ReturnType<typeof requirePersonalResourceSession>,
  skill: EngineerDetail['skills'][number]
) {
  const source = personalSkillSourceKey(session.serverInstanceId, skill.id)
  const original =
    agentGlobalSkillService.getBySourceUrl(source) ??
    agentGlobalSkillService.getBySourceUrl(officialSkillSourceKey(skill.id))
  if (
    original &&
    existsSync(path.join(application.getPath('feature.agents.skills'), original.folderName, 'SKILL.md'))
  ) {
    return original
  }
  const key = `${session.userId}:${source}`
  let installation = pendingSkills.get(key)
  if (!installation) {
    installation = installSkill(client, session, skill, original ?? undefined).finally(() => pendingSkills.delete(key))
    pendingSkills.set(key, installation)
  }
  const result = await installation
  session.assertCurrent()
  return result
}

function findExistingConnector(reference: string) {
  return mcpServerService.list({}).items.find((server) => server.reference === reference)
}

function seedMockSkill(): void {
  const skillId = 9201
  const sourceUrl = officialSkillSourceKey(skillId)
  const contentHash = createHash('sha256').update('mock-quality-skill-1.0.0').digest('hex')
  const existing = agentGlobalSkillService.getBySourceUrl(sourceUrl)
  const values = {
    name: 'quality-analysis',
    displayName: '质量异常分析',
    displayNameEn: 'Quality Analysis',
    description: '用于验收官方工程师 Skill 缓存状态的开发环境夹具。',
    descriptionEn: 'Development fixture for official engineer Skill cache status.',
    folderName: officialSkillFolderName(skillId),
    source: 'local',
    sourceUrl,
    author: 'MEA Mock',
    version: '1.0.0',
    contentHash,
    tags: ['mock', 'engineer'],
    isEnabled: true,
    mirrorEnabled: false
  }

  // The SkillService reconciler removes local catalog rows whose managed
  // library folder is missing. Keep the fixture as a real local Skill so the
  // recruit preparation list can reliably show the cached state after startup.
  const skillRoot = path.join(application.getPath('feature.agents.skills'), values.folderName)
  mkdirSync(skillRoot, { recursive: true })
  writeFileSync(
    path.join(skillRoot, 'SKILL.md'),
    `---\nname: ${values.name}\nversion: ${values.version}\ndescription: ${values.description}\n---\n\n# ${values.displayName}\n\n用于工程师 Mock 验收的本地 Skill。\n`,
    'utf8'
  )
  if (existing) {
    agentGlobalSkillService.update(existing.id, values)
  } else {
    agentGlobalSkillService.insert({ id: randomUUID(), ...values })
  }
}

function seedMockConnector(
  engineerId: number,
  connector: EngineerDetail['connectors'][number],
  state: 'connected' | 'unauthorized' | 'error' | 'disconnected'
): void {
  const reference = `cowork-engineer:mcp:${engineerId}:${connector.slug}:${connector.version}`
  const active = state !== 'disconnected'
  const trusted = state === 'connected'
  const existing = findExistingConnector(reference)
  const server = existing
    ? mcpServerService.update(existing.id, {
        isActive: active,
        isTrusted: trusted,
        trustedAt: trusted ? Date.now() : undefined
      })
    : mcpServerService.create({
        name: displayName(connector),
        type: personalConnectorType(connector.transportType ?? '') ?? 'sse',
        description: connector.description ?? '',
        baseUrl: connector.baseUrl ?? undefined,
        headers: {},
        reference,
        tags: ['engineer', 'official', 'mock'],
        installSource: 'manual',
        isActive: active,
        isTrusted: trusted,
        trustedAt: trusted ? Date.now() : undefined,
        shouldConfig: false
      })

  const cache = application.get('CacheService')
  if (state === 'connected') {
    cache.setShared(`mcp.status.${server.id}`, { state: 'connected', lastCheckedAt: Date.now() })
  } else if (state === 'error') {
    cache.setShared(`mcp.status.${server.id}`, {
      state: 'error',
      lastCheckedAt: Date.now(),
      lastError: 'Mock 连接失败，请点击“去连接”查看连接器详情。'
    })
  } else {
    cache.deleteShared(`mcp.status.${server.id}`)
  }
}

function ensureOfficialEngineerMockAcceptanceFixtures(): void {
  if (!isOfficialEngineerMockEnabled() || mockAcceptanceFixturesSeeded) return

  const snapshots = [mockEngineerDetail(9101, false), mockEngineerDetail(9101, true)]
  const stateBySlug: Record<string, 'connected' | 'unauthorized' | 'error' | 'disconnected'> = {
    'mock-quality-data': 'connected',
    'mock-quality-auth': 'unauthorized',
    'mock-quality-failed': 'error',
    'mock-quality-disconnected': 'disconnected'
  }
  seedMockSkill()
  for (const snapshot of snapshots) {
    for (const connector of snapshot.connectors) {
      const state = stateBySlug[connector.slug]
      if (state) seedMockConnector(snapshot.id, connector, state)
    }
  }
  notifyDataApiDataChange([{ endpoint: '/skills', kind: 'projection' }])
  mockAcceptanceFixturesSeeded = true
}

function installConnector(engineerId: number, connector: EngineerDetail['connectors'][number]) {
  const reference = `cowork-engineer:mcp:${engineerId}:${connector.slug}:${connector.version}`
  const existing = findExistingConnector(reference)
  if (existing) return { server: existing, created: false }
  const normalized = normalizeConnector(connector)
  return {
    server: mcpServerService.create({
      ...normalized,
      name: displayName(connector),
      description: connector.description ?? '',
      reference,
      tags: ['engineer', 'official'],
      installSource: 'manual',
      isActive: false,
      isTrusted: false
    }),
    created: true
  }
}

function buildEngineerConfiguration(snapshot: EngineerSnapshot, profile?: EngineerLocalProfile) {
  return {
    engineer: {
      source: 'official',
      officialId: snapshot.id,
      version: snapshot.version,
      contentHash: snapshot.contentHash,
      snapshotId: profile?.currentSnapshotId ?? `${snapshot.id}:${snapshot.version}:${snapshot.contentHash}`,
      guideQuestions: snapshot.guideQuestions,
      enabled: profile?.isEnabled ?? true
    }
  }
}

export class OfficialAgentService {
  private listActiveProfiles(): EngineerLocalProfile[] {
    return engineerStateStore.listProfiles().filter((profile) => {
      if (profile.removed) return false
      if (agentService.getAgent(profile.agentId)) return true
      engineerStateStore.upsertProfile({ ...profile, removed: true, isEnabled: false })
      return false
    })
  }

  async list(query: EngineerListQuery = {}): Promise<EngineerListResponse & { profiles: EngineerLocalProfile[] }> {
    ensureOfficialEngineerMockAcceptanceFixtures()
    const profiles = this.listActiveProfiles()
    if (isOfficialEngineerMockEnabled()) return { ...mockEngineerList(query, profiles), profiles }
    const { client } = buildClient()
    const result = await client.listEngineers(query)
    return { ...result, profiles }
  }

  async detail(id: number): Promise<EngineerDetail> {
    ensureOfficialEngineerMockAcceptanceFixtures()
    if (isOfficialEngineerMockEnabled()) {
      const profile = engineerStateStore.getProfile(id)
      return EngineerDetailSchema.parse(
        mockEngineerDetail(id, Boolean(profile && !profile.removed && profile.updateAvailable))
      )
    }
    const { client, session } = buildClient()
    try {
      return await client.getEngineer(id)
    } catch (error) {
      session.assertCurrent()
      const profile = engineerStateStore.getProfile(id)
      const snapshot =
        profile && !profile.removed ? engineerStateStore.getSnapshot(profile.currentSnapshotId) : undefined
      if (!snapshot) throw error
      const display = omit(snapshot, ['instructions', 'schemaVersion'])
      return EngineerDetailSchema.parse({ ...display, canRecruit: false })
    }
  }

  private async applyRemoteSnapshot(
    client: PersonalResourceClient | undefined,
    session: ReturnType<typeof requirePersonalResourceSession> | undefined,
    command: { id: number; version: string; contentHash?: string },
    remote: EngineerRecruitResult
  ): Promise<EngineerRecruitResult> {
    const snapshot = { ...remote.snapshot, contentHash: remote.contentHash }
    if (snapshot.id !== command.id || snapshot.version !== command.version) {
      throw new Error('工程师版本已变化，请刷新后重试')
    }
    if (command.contentHash && command.contentHash.toLowerCase() !== remote.contentHash.toLowerCase()) {
      throw new Error('工程师内容摘要已变化，请刷新后重试')
    }

    const current = engineerStateStore.getProfile(snapshot.id)
    const existingAgent = current ? agentService.getAgent(current.agentId) : null
    const previousSkillUpdates = existingAgent
      ? agentGlobalSkillService.listJoinByAgent(existingAgent.id).map((item) => ({
          skillId: item.skillId,
          isEnabled: item.isEnabled
        }))
      : []
    const previousRuntimeSkills = existingAgent ? engineerStateStore.getRuntimeSkills(existingAgent.id) : []
    const installedSkills: Array<Awaited<ReturnType<typeof installSkill>>> = []
    const createdConnectorIds: string[] = []
    let createdAgentId: string | undefined
    let snapshotId = ''

    try {
      const activeSkills = snapshot.skills.filter((skill) => skill.status === 'active' && skill.enabled === 1)
      if (activeSkills.length > 0 && (!client || !session)) {
        throw new Error('工程师技能资源不可用')
      }
      for (const skill of activeSkills) {
        installedSkills.push(await ensureSkill(client!, session!, skill))
      }
      const activeConnectors = snapshot.connectors.filter(
        (connector) => connector.status === 'active' && connector.enabled === 1
      )
      const connectorResults: Array<ReturnType<typeof installConnector>> = []
      for (const connector of activeConnectors) {
        const result =
          client && session
            ? await syncEngineerMcp(client, session, connector, snapshot.id)
            : installConnector(snapshot.id, connector)
        if (result.created) createdConnectorIds.push(result.server.id)
        connectorResults.push(result)
      }
      const connectors = connectorResults.map((result) => result.server)
      const skillIds = installedSkills.map((skill) => skill.id)
      snapshotId = engineerStateStore.saveSnapshot(snapshot)

      if (existingAgent && current) {
        const existingSkillIds = previousSkillUpdates.map((item) => item.skillId)
        const allSkillIds = new Set([...existingSkillIds, ...skillIds])
        const updated = agentService.updateAgent(existingAgent.id, {
          name: snapshot.name,
          description: snapshot.description,
          instructions: snapshot.instructions,
          model: existingAgent.model,
          mcps: connectors.map((connector) => connector.id),
          skillUpdates: [...allSkillIds].map((skillId) => ({ skillId, isEnabled: skillIds.includes(skillId) })),
          configuration: buildEngineerConfiguration(snapshot, { ...current, currentSnapshotId: snapshotId })
        })
        if (!updated) throw new Error('本地工程师不存在，无法更新')
        engineerStateStore.replaceBindings(
          existingAgent.id,
          snapshotId,
          activeSkills.map((skill, index) => ({
            officialSkillId: skill.id,
            skillId: installedSkills[index].id,
            version: installedSkills[index].version ?? '',
            contentHash: installedSkills[index].contentHash,
            isEnabled: true
          })),
          activeConnectors.map((connector, index) => ({
            officialConnectorId: connector.id,
            mcpServerId: connectors[index].id,
            version: connector.version ?? '',
            isEnabled: true
          }))
        )
        engineerStateStore.replaceRuntimeSkills(
          existingAgent.id,
          activeSkills.map((skill, index) => ({
            officialSkillId: skill.id,
            skillId: installedSkills[index].id,
            version: installedSkills[index].version ?? '',
            contentHash: installedSkills[index].contentHash,
            isEnabled: true
          }))
        )
        engineerStateStore.upsertProfile({
          ...current,
          currentVersion: snapshot.version,
          currentContentHash: snapshot.contentHash,
          currentSnapshotId: snapshotId,
          latestVersion: snapshot.version,
          updateAvailable: false,
          marketStatus: 'published',
          removed: false
        })
        return remote
      }

      const agent = agentService.createAgentWithId(randomUUID(), {
        type: 'claude-code',
        name: snapshot.name,
        description: snapshot.description,
        instructions: snapshot.instructions,
        model: resolveModel(),
        mcps: connectors.map((connector) => connector.id),
        skillIds,
        configuration: buildEngineerConfiguration(snapshot)
      })
      createdAgentId = agent.id
      engineerStateStore.replaceBindings(
        agent.id,
        snapshotId,
        activeSkills.map((skill, index) => ({
          officialSkillId: skill.id,
          skillId: installedSkills[index].id,
          version: installedSkills[index].version ?? '',
          contentHash: installedSkills[index].contentHash,
          isEnabled: true
        })),
        activeConnectors.map((connector, index) => ({
          officialConnectorId: connector.id,
          mcpServerId: connectors[index].id,
          version: connector.version ?? '',
          isEnabled: true
        }))
      )
      engineerStateStore.replaceRuntimeSkills(
        agent.id,
        activeSkills.map((skill, index) => ({
          officialSkillId: skill.id,
          skillId: installedSkills[index].id,
          version: installedSkills[index].version ?? '',
          contentHash: installedSkills[index].contentHash,
          isEnabled: true
        }))
      )
      engineerStateStore.upsertProfile({
        agentId: agent.id,
        officialId: snapshot.id,
        currentVersion: snapshot.version,
        currentContentHash: snapshot.contentHash,
        currentSnapshotId: snapshotId,
        isEnabled: true,
        latestVersion: snapshot.version,
        updateAvailable: false,
        marketStatus: 'published',
        removed: false
      })
      logger.info('Official engineer recruited', {
        officialId: snapshot.id,
        agentId: agent.id,
        version: snapshot.version
      })
      return remote
    } catch (error) {
      for (const connectorId of createdConnectorIds.reverse()) {
        if (mcpServerService.getByIdSafe(connectorId)) {
          try {
            mcpServerService.delete(connectorId)
          } catch (rollbackError) {
            logger.error('Failed to remove a connector created by an Engineer update', { connectorId, rollbackError })
          }
        }
      }
      try {
        if (existingAgent && current) {
          agentService.updateAgent(existingAgent.id, {
            name: existingAgent.name,
            description: existingAgent.description,
            instructions: existingAgent.instructions,
            model: existingAgent.model,
            mcps: existingAgent.mcps,
            skillUpdates: previousSkillUpdates,
            configuration: existingAgent.configuration
          })
          engineerStateStore.replaceRuntimeSkills(
            existingAgent.id,
            previousRuntimeSkills.map((item) => ({
              officialSkillId: item.officialSkillId,
              skillId: item.skillId,
              version: item.version,
              contentHash: item.contentHash,
              isEnabled: item.isEnabled,
              lastSyncedAt: item.lastSyncedAt
            }))
          )
          engineerStateStore.upsertProfile(current)
        } else {
          if (createdAgentId && agentService.getAgent(createdAgentId)) {
            agentService.deleteAgent(createdAgentId, { permanent: true, deleteSessions: false })
          }
          engineerStateStore.removeProfile(snapshot.id)
        }
      } catch (rollbackError) {
        logger.error('Official Engineer update rollback failed', {
          officialId: snapshot.id,
          agentId: existingAgent?.id ?? createdAgentId,
          rollbackError
        })
      }
      logger.error('Official Engineer update failed and was rolled back', {
        officialId: snapshot.id,
        version: snapshot.version,
        error
      })
      throw error
    }
  }

  async recruit(command: { id: number; version: string; contentHash?: string }): Promise<EngineerRecruitResult> {
    if (isOfficialEngineerMockEnabled()) {
      const remote = EngineerRecruitResultSchema.parse(
        mockEngineerRecruit(command.id, command.version, command.contentHash)
      )
      await this.applyRemoteSnapshot(undefined, undefined, command, {
        ...remote,
        snapshot: mockEngineerSnapshotForLocal(remote.snapshot)
      })
      return remote
    }
    const { client, session } = buildClient()
    const remote = EngineerRecruitResultSchema.parse(await client.recruitEngineer(command))
    return this.applyRemoteSnapshot(client, session, command, remote)
  }

  async listMine(): Promise<EngineerLocalProfile[]> {
    return this.listActiveProfiles()
  }

  async setEnabled(agentId: string, isEnabled: boolean): Promise<EngineerLocalProfile> {
    const profile = engineerStateStore.getProfileByAgentId(agentId)
    if (!profile) throw new Error('本地工程师不存在')
    const agent = agentService.getAgent(agentId)
    if (agent) {
      const configuration = agent.configuration && typeof agent.configuration === 'object' ? agent.configuration : {}
      const engineer =
        'engineer' in configuration && configuration.engineer && typeof configuration.engineer === 'object'
          ? configuration.engineer
          : {}
      agentService.updateAgent(agentId, { configuration: { engineer: { ...engineer, enabled: isEnabled } } })
    }
    const updated = { ...profile, isEnabled }
    engineerStateStore.upsertProfile(updated)
    return updated
  }

  async remove(agentId: string): Promise<void> {
    const profile = engineerStateStore.getProfileByAgentId(agentId)
    if (!profile) return
    agentService.deleteAgent(agentId, { deleteSessions: false })
    engineerStateStore.upsertProfile({ ...profile, removed: true, isEnabled: false })
  }

  /**
   * Synchronize the latest Skill artifacts for one recruited Engineer.
   *
   * This intentionally does not call applyRemoteSnapshot. The Engineer
   * version, instructions, connectors and immutable snapshot stay unchanged.
   * Only the mutable runtime Skill resolution and the existing global Skill
   * rows are updated.
   */
  async syncSkillsForAgent(agentId: string, officialSkillId?: number, expectedVersion?: string): Promise<void> {
    const profile = engineerStateStore.getProfileByAgentId(agentId)
    if (!profile || profile.removed) return
    if (!agentService.getAgent(agentId)) return

    let detail: EngineerDetail
    let client: PersonalResourceClient | undefined
    let session: ReturnType<typeof requirePersonalResourceSession> | undefined
    if (isOfficialEngineerMockEnabled()) {
      detail = EngineerDetailSchema.parse(mockEngineerDetail(profile.officialId, Boolean(profile.updateAvailable)))
    } else {
      const built = buildClient()
      client = built.client
      session = built.session
      detail = EngineerDetailSchema.parse(await client.getEngineer(profile.officialId))
    }

    // A Skill-only release may be applied while the Engineer identity stays
    // identical. If the Engineer itself changed, leave its Skills untouched
    // until the explicit Engineer update flow installs the matching snapshot.
    if (
      detail.version !== profile.currentVersion ||
      !detail.contentHash ||
      detail.contentHash.toLowerCase() !== profile.currentContentHash.toLowerCase()
    ) {
      return
    }

    const activeSkills = detail.skills.filter(
      (skill) =>
        skill.status === 'active' &&
        skill.enabled === 1 &&
        (officialSkillId === undefined || skill.id === officialSkillId)
    )
    if (!client || !session) return

    const priorRuntime = engineerStateStore.getRuntimeSkills(agentId)
    const priorBindings = engineerStateStore.getSkillBindings(agentId, profile.currentSnapshotId)
    const priorByOfficialId = new Map([...priorBindings, ...priorRuntime].map((item) => [item.officialSkillId, item]))
    const installedSkills: Array<Awaited<ReturnType<typeof skillService.installCoworkSkill>>> = []
    for (const skill of activeSkills) {
      const previous = priorByOfficialId.get(skill.id)
      const installedByBinding = previous ? agentGlobalSkillService.getById(previous.skillId) : null
      const stableFolderName = officialSkillFolderName(skill.id)
      const installed =
        agentGlobalSkillService.getBySourceUrl(personalSkillSourceKey(session.serverInstanceId, skill.id)) ??
        agentGlobalSkillService.getBySourceUrl(officialSkillSourceKey(skill.id)) ??
        agentGlobalSkillService.getByFolderName(stableFolderName) ??
        installedByBinding
      installedSkills.push(await installSkill(client, session, skill, installed ?? undefined, expectedVersion))
    }

    const currentJoins = agentGlobalSkillService.listJoinByAgent(agentId)
    const joinBySkillId = new Map(currentJoins.map((item) => [item.skillId, item.isEnabled]))
    const enabledRuntimeSkillIds = new Set<string>()
    for (const [index, skill] of activeSkills.entries()) {
      const previous = priorByOfficialId.get(skill.id)
      const previousEnabled = previous ? joinBySkillId.get(previous.skillId) : undefined
      const enabled = previousEnabled ?? joinBySkillId.get(installedSkills[index].id) ?? true
      if (enabled) enabledRuntimeSkillIds.add(installedSkills[index].id)
    }
    const allSkillIds = new Set([
      ...currentJoins.map((item) => item.skillId),
      ...priorRuntime.map((item) => item.skillId),
      ...priorBindings.map((item) => item.skillId),
      ...installedSkills.map((item) => item.id)
    ])
    const updateSkillIds = officialSkillId === undefined ? [...allSkillIds] : installedSkills.map((skill) => skill.id)
    const updatedAgent = agentService.updateAgent(agentId, {
      skillUpdates: updateSkillIds.map((skillId) => ({
        skillId,
        isEnabled: enabledRuntimeSkillIds.has(skillId)
      }))
    })
    if (!updatedAgent) throw new Error('本地工程师不存在，无法同步技能')
    const activeOfficialSkillIds = new Set(activeSkills.map((skill) => skill.id))
    const runtimeSkills = [
      ...priorBindings.filter((item) => !activeOfficialSkillIds.has(item.officialSkillId)),
      ...priorRuntime.filter((item) => !activeOfficialSkillIds.has(item.officialSkillId)),
      ...activeSkills.map((skill, index) => ({
        officialSkillId: skill.id,
        skillId: installedSkills[index].id,
        version: installedSkills[index].version ?? '',
        contentHash: installedSkills[index].contentHash,
        isEnabled: enabledRuntimeSkillIds.has(installedSkills[index].id)
      }))
    ]
    const runtimeByOfficialId = new Map(runtimeSkills.map((item) => [item.officialSkillId, item]))
    engineerStateStore.replaceRuntimeSkills(
      agentId,
      [...runtimeByOfficialId.values()].map((item) => ({
        officialSkillId: item.officialSkillId,
        skillId: item.skillId,
        version: item.version,
        contentHash: item.contentHash,
        isEnabled: activeOfficialSkillIds.has(item.officialSkillId) && item.isEnabled,
        lastSyncedAt: 'lastSyncedAt' in item ? (item.lastSyncedAt as number) : undefined
      }))
    )
  }

  /**
   * Download one server Skill explicitly requested by the user.
   *
   * The Skill row is updated in place, so every Engineer joined to the same
   * `skillId` resolves the new artifact on the next run. The Engineer profile,
   * configuration version and immutable snapshot are left unchanged.
   */
  async updateSkill(officialSkillId: number, expectedVersion?: string) {
    const profiles = this.listActiveProfiles()
    const boundProfiles = profiles.filter((profile) => {
      const runtime = engineerStateStore
        .getRuntimeSkills(profile.agentId)
        .some((binding) => binding.officialSkillId === officialSkillId)
      const snapshotBindings = engineerStateStore
        .getSkillBindings(profile.agentId, profile.currentSnapshotId)
        .some((binding) => binding.officialSkillId === officialSkillId)
      return runtime || snapshotBindings
    })
    if (boundProfiles.length === 0) throw new Error('该 Skill 尚未绑定到已招募的工程师')

    for (const profile of boundProfiles) {
      await this.syncSkillsForAgent(profile.agentId, officialSkillId, expectedVersion)
    }

    const installed = boundProfiles
      .map((profile) =>
        engineerStateStore
          .getRuntimeSkills(profile.agentId)
          .find((binding) => binding.officialSkillId === officialSkillId)
      )
      .map((binding) => (binding ? agentGlobalSkillService.getById(binding.skillId) : null))
      .find((skill): skill is NonNullable<typeof skill> => Boolean(skill))
    if (!installed) throw new Error('Skill 更新后未找到本地缓存')
    if (expectedVersion && installed.version !== expectedVersion) {
      throw new Error('技能版本已变化，请刷新后重试')
    }
    return {
      skillId: officialSkillId,
      version: installed.version ?? '',
      contentHash: installed.contentHash
    }
  }

  async checkUpdates(): Promise<EngineerVersionCheckResponse> {
    const profiles = this.listActiveProfiles()
    const versions: EngineerVersionIdentity[] = profiles.map((profile) => ({
      id: profile.officialId,
      version: profile.currentVersion,
      contentHash: profile.currentContentHash
    }))
    const response = EngineerVersionCheckResponseSchema.parse(
      isOfficialEngineerMockEnabled()
        ? mockEngineerVersionCheck(versions)
        : await buildClient().client.checkEngineerVersions(versions)
    )
    for (const item of response.items) {
      const profile = engineerStateStore.getProfile(item.id)
      if (!profile) continue
      engineerStateStore.upsertProfile({
        ...profile,
        latestVersion: item.latestVersion ?? profile.currentVersion,
        updateAvailable: item.updateAvailable,
        marketStatus: item.marketStatus,
        lastCheckedAt: Date.now()
      })
    }
    return response
  }

  async update(command: EngineerUpdateCommand): Promise<EngineerRecruitResult> {
    if (isOfficialEngineerMockEnabled()) {
      const remote = EngineerRecruitResultSchema.parse(
        mockEngineerUpdate(command.id, {
          targetVersion: command.targetVersion,
          targetContentHash: command.targetContentHash
        })
      )
      await this.applyRemoteSnapshot(
        undefined,
        undefined,
        { id: command.id, version: command.targetVersion, contentHash: command.targetContentHash },
        { ...remote, snapshot: mockEngineerSnapshotForLocal(remote.snapshot) }
      )
      return remote
    }
    const { client, session } = buildClient()
    const remote = EngineerRecruitResultSchema.parse(await client.updateEngineer(command))
    return this.applyRemoteSnapshot(
      client,
      session,
      { id: command.id, version: command.targetVersion, contentHash: command.targetContentHash },
      remote
    )
  }
}

export const officialAgentService = new OfficialAgentService()
