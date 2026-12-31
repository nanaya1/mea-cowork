import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { and, eq } from 'drizzle-orm'

import { application } from '@application'
import {
  agentOfficialConnectorBindingTable,
  agentOfficialSkillBindingTable,
  agentOfficialSkillRuntimeTable
} from '@data/db/schemas/officialEngineer'
import { agentGlobalSkillService } from '@data/services/AgentGlobalSkillService'
import { agentService } from '@data/services/AgentService'
import { mcpServerService } from '@data/services/McpServerService'
import type {
  EngineerBlockedItem,
  EngineerPreflightResult,
  EngineerSnapshot
} from '@shared/data/types/officialEngineer'

import { syncEngineerMcp } from './engineerMcpConnection'
import { clearEngineerMcpPolicy, setEngineerMcpBindings } from './engineerMcpPolicy'
import { engineerStateStore } from './EngineerStateStore'
import { isOfficialEngineerMockEnabled } from './OfficialEngineerMock'
import { requirePersonalResourceSession } from './personalAccountRuntime'
import { PersonalResourceClient } from './PersonalResourceClient'

/**
 * Checks an official Engineer's locked snapshot immediately before execution.
 * Ordinary Cherry Agents pass through without an extra database read beyond the
 * profile lookup. The check is deliberately fail-closed for official resources.
 */
export class EngineerPreflightService {
  /** 捕获本轮已经通过复核的工程师版本和实际装载资源，供消息历史追溯 */
  captureResources(agentId: string, snapshotId: string | null, selectedMcpIds?: readonly string[]) {
    const profile = engineerStateStore.getProfileByAgentId(agentId)
    if (!snapshotId || !profile || profile.currentSnapshotId !== snapshotId) return undefined
    const snapshot = engineerStateStore.getSnapshot(snapshotId)
    if (!snapshot) return undefined
    const selected = engineerStateStore.getRuntimeSkills(agentId)
    const bindings = selected.length ? selected : engineerStateStore.getSkillBindings(agentId, snapshotId)
    const runtimeConnectors = application
      .get('DbService')
      .getDb()
      .select()
      .from(agentOfficialConnectorBindingTable)
      .where(
        and(
          eq(agentOfficialConnectorBindingTable.agentId, agentId),
          eq(agentOfficialConnectorBindingTable.snapshotId, snapshotId)
        )
      )
      .all()
    return {
      officialId: profile.officialId,
      version: profile.currentVersion,
      contentHash: profile.currentContentHash,
      skills: bindings
        .filter((item) => item.isEnabled)
        .flatMap((item) => {
          const installed = agentGlobalSkillService.getById(item.skillId)
          return installed
            ? [
                {
                  id: item.officialSkillId,
                  version: installed.version ?? null,
                  contentHash: installed.contentHash
                }
              ]
            : []
        }),
      connectorIds: runtimeConnectors
        .filter(
          (binding) =>
            binding.isEnabled && (selectedMcpIds === undefined || selectedMcpIds.includes(binding.mcpServerId))
        )
        .map((binding) => binding.officialConnectorId)
    }
  }

  check(agentId: string, selectedMcpIds?: readonly string[]): EngineerPreflightResult {
    const checkedAt = Date.now()
    const profile = engineerStateStore.getProfileByAgentId(agentId)
    if (!profile) {
      const agent = agentService.getAgent(agentId)
      const engineer =
        agent?.configuration && typeof agent.configuration === 'object' && !Array.isArray(agent.configuration)
          ? (agent.configuration as Record<string, unknown>).engineer
          : undefined
      if (
        !engineer ||
        typeof engineer !== 'object' ||
        Array.isArray(engineer) ||
        (engineer as Record<string, unknown>).source !== 'local'
      ) {
        return { agentId, officialId: null, snapshotId: null, canRun: true, blockedBy: [], checkedAt }
      }

      const blockedBy: EngineerBlockedItem[] = []
      const engineerMetadata = engineer as Record<string, unknown>
      if (!agent) {
        blockedBy.push({ kind: 'engineer', id: agentId, reason: 'agent_missing', message: '本地工程师不存在或已移除' })
      }
      if (engineerMetadata.enabled === false) {
        blockedBy.push({ kind: 'engineer', id: agentId, reason: 'disabled', message: '工程师已停用' })
      }
      if (agent && selectedMcpIds !== undefined) {
        this.checkLocalConnectors(this.resolveLocalConnectorIds(agent.mcps, selectedMcpIds), blockedBy)
      }
      if (agent) this.checkLocalSkills(agentId, blockedBy)
      return { agentId, officialId: null, snapshotId: null, canRun: blockedBy.length === 0, blockedBy, checkedAt }
    }

    const blockedBy: EngineerBlockedItem[] = []
    const agent = agentService.getAgent(agentId)
    if (!agent || profile.removed) {
      blockedBy.push({
        kind: 'engineer',
        id: profile.officialId,
        version: profile.currentVersion,
        reason: 'agent_missing',
        message: '本地工程师不存在或已移除'
      })
    }
    if (!profile.isEnabled) {
      blockedBy.push({
        kind: 'engineer',
        id: profile.officialId,
        version: profile.currentVersion,
        reason: 'disabled',
        message: '工程师已停用'
      })
    }

    const snapshot = profile.currentSnapshotId ? engineerStateStore.getSnapshot(profile.currentSnapshotId) : undefined
    if (!snapshot) {
      blockedBy.push({
        kind: 'engineer',
        id: profile.officialId,
        version: profile.currentVersion,
        reason: 'snapshot_missing',
        message: '工程师本地版本快照不存在'
      })
      return {
        agentId,
        officialId: profile.officialId,
        snapshotId: profile.currentSnapshotId ?? null,
        canRun: false,
        blockedBy,
        checkedAt
      }
    }

    this.checkSkills(agentId, profile.currentSnapshotId, snapshot, blockedBy)
    this.checkConnectors(agentId, profile.currentSnapshotId, snapshot, blockedBy)

    return {
      agentId,
      officialId: profile.officialId,
      snapshotId: profile.currentSnapshotId,
      canRun: blockedBy.length === 0,
      blockedBy,
      checkedAt
    }
  }

  private resolveLocalConnectorIds(
    boundMcpIds: readonly string[] | null | undefined,
    selectedMcpIds?: readonly string[]
  ) {
    return [...new Set([...(boundMcpIds ?? []), ...(selectedMcpIds ?? [])])]
  }

  private checkLocalConnectors(serverIds: readonly string[], blockedBy: EngineerBlockedItem[]) {
    for (const serverId of serverIds) {
      const server = mcpServerService.getByIdSafe(serverId)
      if (!server || !server.isActive || server.isTrusted !== true) {
        const message = !server
          ? `连接器 ${serverId} 尚未安装，请先完成连接`
          : !server.isActive
            ? `连接器 ${server.name} 已关闭，请重新开启后再试`
            : `连接器 ${server.name} 尚未完成授权，请先授权后再试`
        blockedBy.push({
          kind: 'mcp',
          id: serverId,
          ...(server ? { localResourceId: server.id } : {}),
          reason: !server ? 'not_installed' : !server.isActive ? 'inactive' : 'not_trusted',
          message
        })
      }
    }
  }

  private checkLocalSkills(agentId: string, blockedBy: EngineerBlockedItem[]) {
    const joins = agentGlobalSkillService.listJoinByAgent(agentId)
    for (const join of joins) {
      const skill = agentGlobalSkillService.getById(join.skillId)
      if (!skill || !skill.isGlobalEnabled || !join.isEnabled) {
        blockedBy.push({
          kind: 'skill',
          id: join.skillId,
          reason: !skill ? 'not_installed' : !skill.isGlobalEnabled ? 'globally_disabled' : 'agent_disabled',
          message: `技能 ${skill?.displayName || skill?.name || join.skillId} ${!skill ? '尚未安装' : '已关闭'}，请先恢复技能状态`
        })
      }
    }
  }

  /**
   * Performs the persisted preflight and, when it passes, verifies every bound
   * MCP connector through the real runtime. The homepage uses `check` only so
   * rendering a picker never starts servers or opens an authorization window.
   */
  async checkWithRuntime(
    agentId: string,
    windowId?: string,
    selectedMcpIds?: readonly string[]
  ): Promise<EngineerPreflightResult> {
    setEngineerMcpBindings(agentId, [])
    const staticResult = this.check(agentId, selectedMcpIds)
    if (!staticResult.canRun) return staticResult

    const profile = engineerStateStore.getProfileByAgentId(agentId)
    if (!profile) {
      const agent = agentService.getAgent(agentId)
      const engineer =
        agent?.configuration && typeof agent.configuration === 'object' && !Array.isArray(agent.configuration)
          ? (agent.configuration as Record<string, unknown>).engineer
          : undefined
      if (
        selectedMcpIds === undefined ||
        !engineer ||
        typeof engineer !== 'object' ||
        Array.isArray(engineer) ||
        (engineer as Record<string, unknown>).source !== 'local' ||
        !agent
      ) {
        return staticResult
      }

      const blockedBy = [...staticResult.blockedBy]
      await this.checkLocalConnectorRuntime(
        this.resolveLocalConnectorIds(agent.mcps, selectedMcpIds),
        blockedBy,
        windowId
      )
      return {
        ...staticResult,
        canRun: blockedBy.length === 0,
        blockedBy,
        checkedAt: Date.now()
      }
    }
    const snapshot = profile.currentSnapshotId ? engineerStateStore.getSnapshot(profile.currentSnapshotId) : undefined
    if (!snapshot) return staticResult

    const db = application.get('DbService').getDb()
    const bindings = db
      .select()
      .from(agentOfficialConnectorBindingTable)
      .where(
        and(
          eq(agentOfficialConnectorBindingTable.agentId, agentId),
          eq(agentOfficialConnectorBindingTable.snapshotId, profile.currentSnapshotId)
        )
      )
      .all()
    const bindingByOfficialId = new Map(bindings.map((binding) => [binding.officialConnectorId, binding]))
    const blockedBy = [...staticResult.blockedBy]
    const session = isOfficialEngineerMockEnabled() ? undefined : this.verifySession(blockedBy, profile.officialId)
    const client = session ? new PersonalResourceClient(session) : undefined
    let runtimeConnectors = snapshot.connectors
    const readyConnectorIds: string[] = []

    // 本机安装状态不能代表服务端的企业和分组授权，每轮使用之前重新核对
    if (session && client) {
      try {
        const result = await client.checkEngineerVersions([
          {
            id: profile.officialId,
            version: profile.currentVersion,
            contentHash: profile.currentContentHash
          }
        ])
        session.assertCurrent()
        const live = result.items.find(
          (item) =>
            item.id === profile.officialId &&
            item.version === profile.currentVersion &&
            item.contentHash === profile.currentContentHash
        )
        if (!live) throw new Error('缺少工程师版本检查结果')
        if (!live.canRun) blockedBy.push(...live.blockedBy)
        if (!live.canRun && !live.blockedBy.length) throw new Error('工程师当前不可执行')
        if (live.canRun) runtimeConnectors = live.connectors ?? []
        if (
          live.canRun &&
          (runtimeConnectors.length !== snapshot.connectors.length ||
            !runtimeConnectors.every((connector) => bindingByOfficialId.has(connector.id)))
        ) {
          throw new Error('工程师连接器检查结果不完整')
        }
      } catch {
        blockedBy.push({
          kind: 'engineer',
          id: profile.officialId,
          reason: 'verification_unavailable',
          message: '暂时无法核实工程师权限，请检查登录和网络后重试'
        })
      }
    }
    if (blockedBy.length) {
      for (const binding of bindings) clearEngineerMcpPolicy(binding.mcpServerId)
      return { ...staticResult, canRun: false, blockedBy, checkedAt: Date.now() }
    }

    // 有安装记录仍可能缺少包内文件，运行前提示修复已领取版本。
    if (session && snapshot.skills.length) {
      const runtimeSkills = engineerStateStore.getRuntimeSkills(agentId)
      const skills = runtimeSkills.length
        ? runtimeSkills
        : engineerStateStore.getSkillBindings(agentId, profile.currentSnapshotId)
      for (const binding of skills.filter((item) => item.isEnabled)) {
        const installed = agentGlobalSkillService.getById(binding.skillId)
        if (
          installed &&
          !existsSync(join(application.getPath('feature.agents.skills'), installed.folderName, 'SKILL.md'))
        ) {
          blockedBy.push({
            kind: 'skill',
            id: binding.officialSkillId,
            reason: 'not_installed',
            message: `技能 ${installed.displayName || installed.name} 的本机文件缺失，请修复工程师`
          })
        }
      }
    }

    if (blockedBy.length) return { ...staticResult, canRun: false, blockedBy, checkedAt: Date.now() }

    for (const connector of runtimeConnectors.filter((item) => item.status === 'active' && item.enabled === 1)) {
      const binding = bindingByOfficialId.get(connector.id)
      let server = binding ? mcpServerService.getByIdSafe(binding.mcpServerId) : null
      if (server && binding && session && client) {
        try {
          const synced = await syncEngineerMcp(client, session, connector, profile.officialId, server.id)
          if (synced.server.id !== server.id) throw new Error('本地连接器绑定已失效')
          server = synced.server
        } catch {
          clearEngineerMcpPolicy(server.id)
          blockedBy.push({
            kind: 'mcp',
            id: connector.id,
            localResourceId: server.id,
            reason: 'runtime_unavailable',
            message: '无法同步工程师连接器，请检查权限和连接状态'
          })
          continue
        }
      }
      if (!binding || !binding.isEnabled || !server || !server.isActive || server.isTrusted !== true) {
        const message = !server
          ? `连接器 ${connector.displayName || connector.name} 尚未安装，请先完成连接`
          : !server.isActive
            ? `连接器 ${connector.displayName || connector.name} 已关闭，请重新开启后再试`
            : `连接器 ${connector.displayName || connector.name} 尚未完成授权，请先授权后再试`
        blockedBy.push({
          kind: 'mcp',
          id: connector.id,
          ...(server ? { localResourceId: server.id } : {}),
          version: connector.version,
          reason: !server
            ? 'not_installed'
            : !server.isActive
              ? 'inactive'
              : server.isTrusted !== true
                ? 'not_trusted'
                : 'disabled',
          message
        })
        break
      }

      try {
        const catalog = application.get('McpCatalogService')
        await catalog.refreshTools(server.id, windowId)
        if (session) {
          const approvedNames = new Set(
            connector.tools
              .filter((tool) => tool.safetyLevel === 'read_only' || tool.safetyLevel === 'local_artifact')
              .map((tool) => tool.name)
          )
          if (
            !catalog
              .listTools(server.id, { includeDisabled: false, audience: 'model' })
              .some((tool) => approvedNames.has(tool.name))
          ) {
            blockedBy.push({
              kind: 'mcp',
              id: connector.id,
              localResourceId: server.id,
              reason: 'runtime_unavailable',
              message: `连接器 ${connector.displayName || connector.name} 没有可用的已批准工具，请联系管理员`
            })
            continue
          }
          readyConnectorIds.push(server.id)
        }
      } catch {
        blockedBy.push({
          kind: 'mcp',
          id: connector.id,
          localResourceId: server.id,
          version: connector.version,
          reason: 'runtime_unavailable',
          message: `连接器 ${connector.displayName || connector.name} 运行态不可用，请重新连接或授权`
        })
        break
      }
    }

    if (!blockedBy.length) setEngineerMcpBindings(agentId, readyConnectorIds)
    return {
      ...staticResult,
      canRun: blockedBy.length === 0,
      blockedBy,
      checkedAt: Date.now()
    }
  }

  private verifySession(blockedBy: EngineerBlockedItem[], officialId: number) {
    try {
      return requirePersonalResourceSession()
    } catch {
      blockedBy.push({
        kind: 'engineer',
        id: officialId,
        reason: 'verification_unavailable',
        message: '请登录雪浪工匠后重试工程师任务'
      })
      return undefined
    }
  }

  private async checkLocalConnectorRuntime(
    serverIds: readonly string[],
    blockedBy: EngineerBlockedItem[],
    windowId?: string
  ) {
    for (const serverId of serverIds) {
      const server = mcpServerService.getByIdSafe(serverId)
      if (!server || !server.isActive || server.isTrusted !== true) continue
      try {
        await application.get('McpCatalogService').refreshTools(server.id, windowId)
      } catch {
        blockedBy.push({
          kind: 'mcp',
          id: serverId,
          localResourceId: server.id,
          reason: 'runtime_unavailable',
          message: `连接器 ${server.name} 连接失败，请重新连接或检查配置`
        })
      }
    }
  }

  private checkSkills(
    agentId: string,
    snapshotId: string,
    snapshot: EngineerSnapshot,
    blockedBy: EngineerBlockedItem[]
  ) {
    const db = application.get('DbService').getDb()
    const runtimeBindings = db
      .select()
      .from(agentOfficialSkillRuntimeTable)
      .where(eq(agentOfficialSkillRuntimeTable.agentId, agentId))
      .all()
    if (runtimeBindings.length > 0) {
      const joins = agentGlobalSkillService.listJoinByAgent(agentId)
      const runtimeByOfficialId = new Map(runtimeBindings.map((binding) => [binding.officialSkillId, binding]))
      const expectedSkills = snapshot.skills.filter((item) => item.enabled === 1)
      const expectedOfficialIds = new Set(expectedSkills.map((skill) => skill.id))
      for (const skill of expectedSkills) {
        if (skill.status !== 'active') {
          blockedBy.push({
            kind: 'skill',
            id: skill.id,
            version: skill.version,
            reason: 'platform_disabled',
            message: `技能 ${skill.displayName || skill.name} 已被平台停用，平台恢复后可继续使用`
          })
          continue
        }
        const binding = runtimeByOfficialId.get(skill.id)
        if (binding && !binding.isEnabled) continue
        const installed = binding ? agentGlobalSkillService.getById(binding.skillId) : null
        const agentJoin = binding ? joins.find((join) => join.skillId === binding.skillId) : undefined
        if (!binding || !installed || !installed.isGlobalEnabled || !agentJoin?.isEnabled) {
          blockedBy.push({
            kind: 'skill',
            id: skill.id,
            version: binding?.version || skill.version,
            reason: !installed ? 'not_installed' : !installed.isGlobalEnabled ? 'globally_disabled' : 'agent_disabled',
            message: `技能 ${installed?.displayName || installed?.name || skill.displayName || skill.name} 不可用`
          })
        }
      }
      for (const binding of runtimeBindings.filter(
        (item) => item.isEnabled && !expectedOfficialIds.has(item.officialSkillId)
      )) {
        const installed = agentGlobalSkillService.getById(binding.skillId)
        const agentJoin = joins.find((join) => join.skillId === binding.skillId)
        if (!installed || !installed.isGlobalEnabled || !agentJoin?.isEnabled) {
          blockedBy.push({
            kind: 'skill',
            id: binding.officialSkillId,
            version: binding.version,
            reason: !installed ? 'not_installed' : !installed.isGlobalEnabled ? 'globally_disabled' : 'agent_disabled',
            message: `技能 ${installed?.displayName || installed?.name || binding.officialSkillId} 不可用`
          })
        }
      }
      return
    }

    // Backward compatibility for Engineers recruited before the mutable
    // runtime-resolution table was introduced.
    const bindings = db
      .select()
      .from(agentOfficialSkillBindingTable)
      .where(
        and(
          eq(agentOfficialSkillBindingTable.agentId, agentId),
          eq(agentOfficialSkillBindingTable.snapshotId, snapshotId)
        )
      )
      .all()
    const bindingByOfficialId = new Map(bindings.map((binding) => [binding.officialSkillId, binding]))

    for (const skill of snapshot.skills.filter((item) => item.enabled === 1)) {
      if (skill.status !== 'active') {
        blockedBy.push({
          kind: 'skill',
          id: skill.id,
          version: skill.version,
          reason: 'platform_disabled',
          message: `技能 ${skill.displayName || skill.name} 已被平台停用，平台恢复后可继续使用`
        })
        continue
      }
      const binding = bindingByOfficialId.get(skill.id)
      const installed = binding ? agentGlobalSkillService.getById(binding.skillId) : null
      const agentJoin = binding
        ? agentGlobalSkillService.listJoinByAgent(agentId).find((join) => join.skillId === binding.skillId)
        : undefined
      if (!binding || !binding.isEnabled || !installed || !installed.isGlobalEnabled || !agentJoin?.isEnabled) {
        blockedBy.push({
          kind: 'skill',
          id: skill.id,
          version: skill.version,
          reason: !installed ? 'not_installed' : !installed.isGlobalEnabled ? 'globally_disabled' : 'agent_disabled',
          message: `技能 ${skill.displayName || skill.name} 不可用`
        })
      }
    }
  }

  private checkConnectors(
    agentId: string,
    snapshotId: string,
    snapshot: EngineerSnapshot,
    blockedBy: EngineerBlockedItem[]
  ) {
    const db = application.get('DbService').getDb()
    const bindings = db
      .select()
      .from(agentOfficialConnectorBindingTable)
      .where(
        and(
          eq(agentOfficialConnectorBindingTable.agentId, agentId),
          eq(agentOfficialConnectorBindingTable.snapshotId, snapshotId)
        )
      )
      .all()
    const bindingByOfficialId = new Map(bindings.map((binding) => [binding.officialConnectorId, binding]))

    for (const connector of snapshot.connectors.filter((item) => item.enabled === 1)) {
      if (connector.status !== 'active') {
        blockedBy.push({
          kind: 'mcp',
          id: connector.id,
          version: connector.version,
          reason: 'platform_disabled',
          message: `连接器 ${connector.displayName || connector.name} 已被平台停用，平台恢复后可继续使用`
        })
        continue
      }
      const binding = bindingByOfficialId.get(connector.id)
      const server = binding ? mcpServerService.getByIdSafe(binding.mcpServerId) : null
      if (!binding || !binding.isEnabled || !server || !server.isActive || server.isTrusted !== true) {
        blockedBy.push({
          kind: 'mcp',
          id: connector.id,
          ...(server ? { localResourceId: server.id } : {}),
          version: connector.version,
          reason: !server
            ? 'not_installed'
            : !server.isActive
              ? 'inactive'
              : server.isTrusted !== true
                ? 'not_trusted'
                : 'disabled',
          message: `连接器 ${connector.displayName || connector.name} 尚未完成连接或授权`
        })
      }
    }
  }
}

export function formatEngineerPreflightFailure(result: EngineerPreflightResult): string {
  const details = result.blockedBy.map((item) => item.message || item.reason).join('；')
  return `工程师运行前检查未通过${details ? `：${details}` : ''}`
}

export const engineerPreflightService = new EngineerPreflightService()
