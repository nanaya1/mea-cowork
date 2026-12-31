import { setupTestDatabase } from '@test-helpers/db'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { agentTable } from '@data/db/schemas/agent'
import { agentGlobalSkillTable } from '@data/db/schemas/agentGlobalSkill'
import { agentSkillTable } from '@data/db/schemas/agentSkill'
import { mcpServerTable } from '@data/db/schemas/mcpServer'
import {
  agentOfficialConnectorBindingTable,
  agentOfficialProfileTable,
  agentOfficialSkillRuntimeTable,
  agentOfficialSnapshotTable
} from '@data/db/schemas/officialEngineer'
import { agentService } from '@data/services/AgentService'
import { managedMcpReference } from '@main/enterprise/engineerMcpConnection'
import { isApprovedEngineerSessionTool } from '@main/enterprise/engineerMcpPolicy'
import { EngineerPreflightService } from '@main/enterprise/EngineerPreflightService'
import * as engineerMock from '@main/enterprise/OfficialEngineerMock'
import * as accountRuntime from '@main/enterprise/personalAccountRuntime'

describe('EngineerPreflightService', () => {
  const dbh = setupTestDatabase()
  const service = new EngineerPreflightService()
  const snapshotId = `3001:1.0.0:${'c'.repeat(64)}`

  beforeEach(() => {
    dbh.db
      .insert(agentTable)
      .values({
        id: 'engineer-preflight-agent',
        type: 'claude-code',
        name: '检查工程师',
        instructions: '检查',
        model: null,
        orderKey: 'a'
      })
      .run()
    dbh.db
      .insert(agentOfficialSnapshotTable)
      .values({
        id: snapshotId,
        officialId: 3001,
        version: '1.0.0',
        contentHash: 'c'.repeat(64),
        payload: {
          id: 3001,
          version: '1.0.0',
          contentHash: 'c'.repeat(64),
          name: '检查工程师',
          description: '',
          recruitCount: 0,
          guideQuestions: [],
          skills: [],
          connectors: [],
          instructions: '检查'
        }
      })
      .run()
    dbh.db
      .insert(agentOfficialProfileTable)
      .values({
        agentId: 'engineer-preflight-agent',
        officialId: 3001,
        currentVersion: '1.0.0',
        currentContentHash: 'c'.repeat(64),
        currentSnapshotId: snapshotId,
        isEnabled: true,
        removed: false
      })
      .run()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    application.get('DbService').withWriteTx((tx) => {
      tx.delete(agentOfficialProfileTable).run()
      tx.delete(agentOfficialConnectorBindingTable).run()
      tx.delete(agentOfficialSkillRuntimeTable).run()
      tx.delete(agentOfficialSnapshotTable).run()
      tx.delete(mcpServerTable).run()
      tx.delete(agentSkillTable).run()
      tx.delete(agentGlobalSkillTable).run()
      tx.delete(agentTable).run()
    })
  })

  it('allows an official Engineer with an intact enabled snapshot', () => {
    expect(service.check('engineer-preflight-agent')).toMatchObject({
      canRun: true,
      officialId: 3001,
      snapshotId
    })
  })

  it('blocks a disabled Engineer before execution', () => {
    dbh.db
      .update(agentOfficialProfileTable)
      .set({ isEnabled: false })
      .where(eq(agentOfficialProfileTable.agentId, 'engineer-preflight-agent'))
      .run()

    const result = service.check('engineer-preflight-agent')
    expect(result.canRun).toBe(false)
    expect(result.blockedBy.map((item) => item.reason)).toContain('disabled')
  })

  it('blocks an official connector until it is active and trusted', () => {
    dbh.db
      .insert(mcpServerTable)
      .values({ id: 'preflight-mcp', name: '连接器', isActive: false, isTrusted: false })
      .run()
    dbh.db
      .insert(agentOfficialConnectorBindingTable)
      .values({
        agentId: 'engineer-preflight-agent',
        snapshotId,
        officialConnectorId: 77,
        mcpServerId: 'preflight-mcp',
        version: '1.0.0',
        isEnabled: true
      })
      .run()
    dbh.db
      .update(agentOfficialSnapshotTable)
      .set({
        payload: {
          id: 3001,
          version: '1.0.0',
          contentHash: 'c'.repeat(64),
          name: '检查工程师',
          description: '',
          recruitCount: 0,
          guideQuestions: [],
          skills: [],
          connectors: [
            {
              id: 77,
              slug: 'preflight-mcp',
              name: '连接器',
              status: 'active',
              enabled: 1,
              version: '1.0.0',
              transportType: 'sse',
              tools: []
            }
          ],
          instructions: '检查'
        }
      })
      .where(eq(agentOfficialSnapshotTable.id, snapshotId))
      .run()

    const result = service.check('engineer-preflight-agent')
    expect(result.canRun).toBe(false)
    expect(result.blockedBy).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'mcp', reason: 'inactive', localResourceId: 'preflight-mcp' })
      ])
    )
  })

  it('probes active trusted connectors through the MCP runtime before allowing execution', async () => {
    const reference = managedMcpReference('preflight-service', 78)
    dbh.db
      .insert(mcpServerTable)
      .values({
        id: 'preflight-runtime-mcp',
        name: '运行态连接器',
        baseUrl: 'https://mcp.test/sse',
        type: 'sse',
        reference,
        isActive: true,
        isTrusted: true
      })
      .run()
    dbh.db
      .insert(agentOfficialConnectorBindingTable)
      .values({
        agentId: 'engineer-preflight-agent',
        snapshotId,
        officialConnectorId: 78,
        mcpServerId: 'preflight-runtime-mcp',
        version: '1.0.0',
        isEnabled: true
      })
      .run()
    dbh.db
      .update(agentOfficialSnapshotTable)
      .set({
        payload: {
          id: 3001,
          version: '1.0.0',
          contentHash: 'c'.repeat(64),
          name: '检查工程师',
          description: '',
          recruitCount: 0,
          guideQuestions: [],
          skills: [],
          connectors: [
            {
              id: 78,
              slug: 'runtime-mcp',
              name: '运行态连接器',
              status: 'active',
              enabled: 1,
              version: '1.0.0',
              transportType: 'sse',
              tools: []
            }
          ],
          instructions: '检查'
        }
      })
      .where(eq(agentOfficialSnapshotTable.id, snapshotId))
      .run()

    const connector = {
      id: 78,
      slug: 'runtime-mcp',
      name: '运行态连接器',
      status: 'active',
      enabled: 1,
      transportType: 'sse',
      tools: [{ name: 'read_report', safetyLevel: 'read_only' }]
    }
    const live = {
      id: 3001,
      version: '1.0.0',
      contentHash: 'c'.repeat(64),
      marketStatus: 'unavailable',
      updateAvailable: false,
      canRun: true,
      blockedBy: [],
      connectors: [connector]
    }
    let baseUrl = 'https://mcp.test/sse'
    const request = vi.fn(async (path: string) =>
      Response.json({
        code: 200,
        data: path.endsWith('/version/check') ? { items: [live] } : { ...connector, baseUrl }
      })
    )
    vi.spyOn(accountRuntime, 'requirePersonalResourceSession').mockReturnValue({
      serverInstanceId: 'preflight-service',
      userId: '2',
      assertCurrent: vi.fn(),
      request
    })
    const refreshTools = vi.fn().mockResolvedValue(undefined)
    const listTools = vi.fn().mockReturnValue([{ name: 'read_report' }, { name: 'new_tool' }])
    const get = application.getContainer().get.bind(application.getContainer())
    vi.spyOn(application, 'get').mockImplementation(((name: string) => {
      if (name === 'McpCatalogService') return { refreshTools, listTools }
      return get(name as Parameters<typeof get>[0])
    }) as typeof application.get)

    const result = await service.checkWithRuntime('engineer-preflight-agent', 'window-1')

    expect(refreshTools).toHaveBeenCalledWith('preflight-runtime-mcp', 'window-1')
    expect(result).toMatchObject({ canRun: true, blockedBy: [] })
    expect(request).toHaveBeenCalledWith('/api/v1/client/engineer/version/check', expect.any(AbortSignal), {
      versions: [{ id: 3001, version: '1.0.0', contentHash: 'c'.repeat(64) }]
    })
    const allowed = (name: string) =>
      isApprovedEngineerSessionTool('engineer-preflight-agent', 'preflight-runtime-mcp', name)
    expect(allowed('read_report')).toBe(true)
    expect(allowed('new_tool')).toBe(false)
    expect(isApprovedEngineerSessionTool('other-agent', 'preflight-runtime-mcp', 'read_report')).toBe(false)

    listTools.mockReturnValue([{ name: 'new_tool' }])
    await expect(service.checkWithRuntime('engineer-preflight-agent')).resolves.toMatchObject({
      canRun: false,
      blockedBy: [expect.objectContaining({ reason: 'runtime_unavailable' })]
    })
    expect(allowed('read_report')).toBe(false)

    baseUrl = 'https://other-mcp.test/sse'
    await expect(service.checkWithRuntime('engineer-preflight-agent')).resolves.toMatchObject({
      canRun: false,
      blockedBy: [expect.objectContaining({ reason: 'inactive' })]
    })
    expect(dbh.db.select().from(mcpServerTable).all()).toMatchObject([
      { id: 'preflight-runtime-mcp', reference, baseUrl, isActive: false, isTrusted: false }
    ])
  })

  it('blocks execution when an active trusted connector cannot refresh its tools', async () => {
    vi.spyOn(engineerMock, 'isOfficialEngineerMockEnabled').mockReturnValue(true)
    dbh.db
      .insert(mcpServerTable)
      .values({
        id: 'preflight-runtime-error-mcp',
        name: '故障连接器',
        isActive: true,
        isTrusted: true
      })
      .run()
    dbh.db
      .insert(agentOfficialConnectorBindingTable)
      .values({
        agentId: 'engineer-preflight-agent',
        snapshotId,
        officialConnectorId: 79,
        mcpServerId: 'preflight-runtime-error-mcp',
        version: '1.0.0',
        isEnabled: true
      })
      .run()
    dbh.db
      .update(agentOfficialSnapshotTable)
      .set({
        payload: {
          id: 3001,
          version: '1.0.0',
          contentHash: 'c'.repeat(64),
          name: '检查工程师',
          description: '',
          recruitCount: 0,
          guideQuestions: [],
          skills: [],
          connectors: [
            {
              id: 79,
              slug: 'runtime-error-mcp',
              name: '故障连接器',
              status: 'active',
              enabled: 1,
              version: '1.0.0',
              transportType: 'sse',
              tools: []
            }
          ],
          instructions: '检查'
        }
      })
      .where(eq(agentOfficialSnapshotTable.id, snapshotId))
      .run()

    const refreshTools = vi.fn().mockRejectedValue(new Error('connection failed'))
    const get = application.getContainer().get.bind(application.getContainer())
    vi.spyOn(application, 'get').mockImplementation(((name: string) => {
      if (name === 'McpCatalogService') return { refreshTools }
      return get(name as Parameters<typeof get>[0])
    }) as typeof application.get)

    const result = await service.checkWithRuntime('engineer-preflight-agent')

    expect(result.canRun).toBe(false)
    expect(result.blockedBy).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'mcp',
          id: 79,
          localResourceId: 'preflight-runtime-error-mcp',
          reason: 'runtime_unavailable'
        })
      ])
    )
  })

  it('blocks a revoked Skill grant and a failed verification before any official execution', async () => {
    const request = vi.fn().mockResolvedValue(
      Response.json({
        code: 200,
        data: {
          items: [
            {
              id: 3001,
              version: '1.0.0',
              contentHash: 'c'.repeat(64),
              marketStatus: 'published',
              updateAvailable: false,
              canRun: false,
              blockedBy: [{ kind: 'skill', id: 88, reason: 'forbidden' }]
            }
          ]
        }
      })
    )
    vi.spyOn(accountRuntime, 'requirePersonalResourceSession').mockReturnValue({
      serverInstanceId: 'preflight-service',
      userId: '2',
      assertCurrent: vi.fn(),
      request
    })
    await expect(service.checkWithRuntime('engineer-preflight-agent')).resolves.toMatchObject({
      canRun: false,
      blockedBy: [{ kind: 'skill', id: 88, reason: 'forbidden' }]
    })
    request.mockRejectedValueOnce(new Error('offline'))
    await expect(service.checkWithRuntime('engineer-preflight-agent')).resolves.toMatchObject({
      canRun: false,
      blockedBy: [expect.objectContaining({ reason: 'verification_unavailable' })]
    })
  })

  it('uses the mutable latest Skill resolution while keeping the snapshot version unchanged', () => {
    dbh.db
      .update(agentOfficialSnapshotTable)
      .set({
        payload: {
          id: 3001,
          version: '1.0.0',
          contentHash: 'c'.repeat(64),
          name: '检查工程师',
          description: '',
          recruitCount: 0,
          guideQuestions: [],
          skills: [
            {
              id: 88,
              slug: 'runtime-skill',
              name: 'runtime-skill',
              status: 'active',
              enabled: 1,
              version: '1.0.0',
              contentHash: 'd'.repeat(64),
              packageFileCode: 'e'.repeat(32)
            }
          ],
          connectors: [],
          instructions: '检查'
        }
      })
      .where(eq(agentOfficialSnapshotTable.id, snapshotId))
      .run()
    dbh.db
      .insert(agentGlobalSkillTable)
      .values({
        id: 'runtime-skill-local',
        name: 'runtime-skill',
        folderName: 'runtime-skill',
        source: 'local',
        contentHash: 'f'.repeat(64),
        version: '2.0.0',
        isEnabled: true
      })
      .run()
    dbh.db
      .insert(agentSkillTable)
      .values({ agentId: 'engineer-preflight-agent', skillId: 'runtime-skill-local', isEnabled: true })
      .run()
    dbh.db
      .insert(agentOfficialSkillRuntimeTable)
      .values({
        agentId: 'engineer-preflight-agent',
        officialSkillId: 88,
        skillId: 'runtime-skill-local',
        version: '2.0.0',
        contentHash: 'f'.repeat(64),
        isEnabled: true,
        lastSyncedAt: Date.now()
      })
      .run()

    expect(service.check('engineer-preflight-agent')).toMatchObject({ canRun: true })
  })

  it('preflights local Engineer bindings without using the official snapshot tables', async () => {
    const localAgentId = 'local-engineer-preflight-agent'
    dbh.db
      .insert(agentTable)
      .values({
        id: localAgentId,
        type: 'pi-durable',
        name: '本地检查工程师',
        instructions: '检查',
        model: null,
        orderKey: 'b',
        configuration: { engineer: { source: 'local', enabled: true, version: '1.0.0' } }
      })
      .run()
    dbh.db
      .insert(agentGlobalSkillTable)
      .values({
        id: 'local-preflight-skill',
        name: 'local-preflight-skill',
        folderName: 'local-preflight-skill',
        source: 'local',
        contentHash: 'f'.repeat(64),
        version: '1.0.0',
        isEnabled: true
      })
      .run()
    dbh.db
      .insert(agentSkillTable)
      .values({ agentId: localAgentId, skillId: 'local-preflight-skill', isEnabled: true })
      .run()

    dbh.db
      .insert(mcpServerTable)
      .values([
        { id: 'local-preflight-selected', name: '已选连接器', isActive: true, isTrusted: true },
        { id: 'local-preflight-untrusted', name: '待授权连接器', isActive: true, isTrusted: false },
        { id: 'local-preflight-unselected', name: '未选连接器', isActive: false, isTrusted: false }
      ])
      .run()

    const refreshTools = vi.fn().mockRejectedValue(new Error('连接失败'))
    const get = application.getContainer().get.bind(application.getContainer())
    vi.spyOn(application, 'get').mockImplementation(((name: string) => {
      if (name === 'McpCatalogService') return { refreshTools }
      return get(name as Parameters<typeof get>[0])
    }) as typeof application.get)

    expect(service.check(localAgentId)).toMatchObject({ canRun: true, officialId: null, snapshotId: null })
    expect(service.check(localAgentId, ['local-preflight-selected'])).toMatchObject({ canRun: true })
    expect(service.check(localAgentId, ['local-preflight-unselected'])).toMatchObject({
      canRun: false,
      blockedBy: [expect.objectContaining({ kind: 'mcp', id: 'local-preflight-unselected', reason: 'inactive' })]
    })
    expect(service.check(localAgentId, ['local-preflight-untrusted'])).toMatchObject({
      canRun: false,
      blockedBy: [expect.objectContaining({ kind: 'mcp', id: 'local-preflight-untrusted', reason: 'not_trusted' })]
    })
    expect(service.check(localAgentId, ['local-preflight-missing'])).toMatchObject({
      canRun: false,
      blockedBy: [expect.objectContaining({ kind: 'mcp', id: 'local-preflight-missing', reason: 'not_installed' })]
    })
    const runtimeFailure = await service.checkWithRuntime(localAgentId, 'window-local', ['local-preflight-selected'])
    expect(runtimeFailure).toMatchObject({
      canRun: false,
      blockedBy: [
        expect.objectContaining({ kind: 'mcp', id: 'local-preflight-selected', reason: 'runtime_unavailable' })
      ]
    })
    expect(refreshTools).toHaveBeenCalledWith('local-preflight-selected', 'window-local')
    refreshTools.mockResolvedValue(undefined)
    await expect(
      service.checkWithRuntime(localAgentId, 'window-local', ['local-preflight-selected'])
    ).resolves.toMatchObject({
      canRun: true
    })
    agentService.updateAgent(localAgentId, { mcps: ['local-preflight-unselected'] })
    expect(service.check(localAgentId)).toMatchObject({ canRun: true })
    expect(service.check(localAgentId, [])).toMatchObject({ canRun: false })

    dbh.db
      .update(agentGlobalSkillTable)
      .set({ isEnabled: false })
      .where(eq(agentGlobalSkillTable.id, 'local-preflight-skill'))
      .run()
    expect(service.check(localAgentId)).toMatchObject({
      canRun: false,
      blockedBy: [expect.objectContaining({ kind: 'skill', reason: 'globally_disabled' })]
    })

    dbh.db
      .update(agentTable)
      .set({ configuration: { engineer: { source: 'local', enabled: false, version: '1.0.0' } } })
      .where(eq(agentTable.id, localAgentId))
      .run()
    expect(service.check(localAgentId).blockedBy).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'engineer', reason: 'disabled' })])
    )
  })
})
