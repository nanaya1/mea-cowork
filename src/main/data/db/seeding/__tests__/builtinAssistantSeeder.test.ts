import { setupTestDatabase } from '@test-helpers/db'
import { eq, isNull, sql } from 'drizzle-orm'
import { app } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { agentTable } from '@data/db/schemas/agent'
import { agentGlobalSkillTable } from '@data/db/schemas/agentGlobalSkill'
import { agentSessionTable } from '@data/db/schemas/agentSession'
import { agentSkillTable } from '@data/db/schemas/agentSkill'
import { agentWorkspaceTable } from '@data/db/schemas/agentWorkspace'
import { appStateTable } from '@data/db/schemas/appState'
import { agentMcpServerTable } from '@data/db/schemas/assistantRelations'
import { mcpServerTable } from '@data/db/schemas/mcpServer'
import { userModelTable } from '@data/db/schemas/userModel'
import { BuiltinAssistantSeeder } from '@data/db/seeding/seeders/builtinAssistantSeeder'
import { LegacyDefaultModelSeeder } from '@data/db/seeding/seeders/legacyDefaultModelSeeder'
import { SeedRunner } from '@data/db/seeding/SeedRunner'
import type { ISeeder } from '@data/db/types'
import { agentService } from '@data/services/AgentService'
import { generateOrderKeyBetween } from '@data/services/utils/orderKey'
import { AGENT_WORKSPACE_TYPE } from '@shared/data/api/schemas/agentWorkspaces'
import { CHERRYAI_DEFAULT_UNIQUE_MODEL_ID } from '@shared/data/presets/cherryai'

function builtinAgents(db: ReturnType<typeof setupTestDatabase>['db']) {
  return db
    .select()
    .from(agentTable)
    .where(sql`json_extract(${agentTable.configuration}, '$.builtin_role') = 'assistant'`)
    .all()
}

describe('BuiltinAssistantSeeder', () => {
  const dbh = setupTestDatabase()

  beforeEach(() => {
    vi.mocked(app.getPreferredSystemLanguages).mockReturnValue(['en-US'])
  })

  it('skips initialization when the current version 7 journal entry exists', () => {
    const seeder = new BuiltinAssistantSeeder()
    expect(seeder.version).toBe('7')
    dbh.db
      .insert(appStateTable)
      .values({ key: 'seed:cherryAssistant', value: { version: '7' } })
      .run()
    const run = vi.spyOn(seeder, 'run')
    new SeedRunner(dbh.db).runAll([seeder])
    expect(run).not.toHaveBeenCalled()
  })

  function insertOrdinaryAgent(): string {
    const id = 'ordinary-agent'
    dbh.db
      .insert(agentTable)
      .values({
        id,
        type: 'claude-code',
        name: 'Ordinary Agent',
        description: '',
        instructions: 'Ordinary instructions',
        orderKey: generateOrderKeyBetween(null, null)
      })
      .run()
    return id
  }

  it('creates the builtin agent without any seeded session in a fresh library', () => {
    new BuiltinAssistantSeeder().run(dbh.db)

    const [agent] = builtinAgents(dbh.db)
    expect(agent).toMatchObject({
      type: 'claude-code',
      name: '雪浪工匠',
      description: '',
      instructions: '',
      model: null
    })
    expect(agent.configuration).toMatchObject({
      avatar: '🤖',
      permission_mode: 'acceptEdits',
      bootstrap_completed: true,
      env_vars: {},
      builtin_role: 'assistant'
    })
    expect(dbh.db.select().from(agentSessionTable).all()).toHaveLength(0)
  })

  it('clears the legacy avatar on an existing builtin assistant', () => {
    const id = insertOrdinaryAgent()
    dbh.db
      .update(agentTable)
      .set({ name: '雪浪工匠', configuration: { builtin_role: 'assistant', avatar: '🍒' } })
      .where(eq(agentTable.id, id))
      .run()

    new BuiltinAssistantSeeder().run(dbh.db)

    expect(builtinAgents(dbh.db)[0]?.configuration).toMatchObject({ avatar: '' })
  })

  it('backfills enabled resources without overriding explicit exclusions', () => {
    dbh.db
      .insert(mcpServerTable)
      .values([
        { id: 'mcp-enabled', name: 'Enabled MCP', isActive: true },
        { id: 'mcp-excluded', name: 'Excluded MCP', isActive: true }
      ])
      .run()
    dbh.db
      .insert(agentGlobalSkillTable)
      .values([
        {
          id: 'skill-enabled',
          name: 'Enabled Skill',
          folderName: 'enabled-skill',
          source: 'user',
          contentHash: 'a',
          isEnabled: true
        },
        {
          id: 'skill-excluded',
          name: 'Excluded Skill',
          folderName: 'excluded-skill',
          source: 'user',
          contentHash: 'b',
          isEnabled: true
        }
      ])
      .run()
    dbh.db
      .insert(agentTable)
      .values({
        id: 'builtin-existing',
        type: 'claude-code',
        name: '雪浪工匠',
        description: '',
        instructions: '',
        configuration: { builtin_role: 'assistant', excluded_mcp_server_ids: ['mcp-excluded'] },
        orderKey: generateOrderKeyBetween(null, null)
      })
      .run()
    dbh.db
      .insert(agentSkillTable)
      .values({ agentId: 'builtin-existing', skillId: 'skill-excluded', isEnabled: false })
      .run()

    new BuiltinAssistantSeeder().run(dbh.db)

    expect(dbh.db.select().from(agentMcpServerTable).all()).toEqual([
      expect.objectContaining({ agentId: 'builtin-existing', mcpServerId: 'mcp-enabled' })
    ])
    expect(dbh.db.select().from(agentSkillTable).all()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ agentId: 'builtin-existing', skillId: 'skill-enabled', isEnabled: true }),
        expect.objectContaining({ agentId: 'builtin-existing', skillId: 'skill-excluded', isEnabled: false })
      ])
    )
  })

  it('creates the builtin agent as 雪浪工匠 for Chinese systems', () => {
    vi.mocked(app.getPreferredSystemLanguages).mockReturnValue(['zh-CN'])

    new BuiltinAssistantSeeder().run(dbh.db)

    const [agent] = builtinAgents(dbh.db)
    expect(agent.name).toBe('雪浪工匠')
  })

  it.each(['默认小助手', 'Cherry 小助手', '工匠智能体', 'Cherry Assistant', 'MEA Cowork'])(
    'renames the stock builtin agent named %s to 雪浪工匠',
    (stockName) => {
      dbh.db
        .insert(agentTable)
        .values({
          id: 'builtin-old-name',
          type: 'claude-code',
          name: stockName,
          description: '',
          instructions: '',
          model: null,
          configuration: { builtin_role: 'assistant' },
          orderKey: generateOrderKeyBetween(null, null)
        })
        .run()

      new BuiltinAssistantSeeder().run(dbh.db)

      const [agent] = dbh.db.select().from(agentTable).where(eq(agentTable.id, 'builtin-old-name')).all()
      expect(agent.name).toBe('雪浪工匠')
      expect(builtinAgents(dbh.db)).toHaveLength(1)
    }
  )

  it('updates the version 6 stock name once and preserves subsequent edits', () => {
    const runner = new SeedRunner(dbh.db)
    const seeder = new BuiltinAssistantSeeder()
    seeder.run(dbh.db)
    dbh.db.update(agentTable).set({ name: 'MEA Cowork' }).run()
    dbh.db
      .insert(appStateTable)
      .values({ key: 'seed:cherryAssistant', value: { version: '6' } })
      .run()
    runner.runAll([seeder])
    expect(builtinAgents(dbh.db)[0].name).toBe('雪浪工匠')
    dbh.db.update(agentTable).set({ name: '我的智能体' }).run()
    runner.runAll([seeder])
    expect(builtinAgents(dbh.db)[0].name).toBe('我的智能体')
  })

  it('preserves a user-renamed builtin agent', () => {
    dbh.db
      .insert(agentTable)
      .values({
        id: 'builtin-renamed',
        type: 'claude-code',
        name: '我的智能体',
        description: '',
        instructions: '',
        model: null,
        configuration: { builtin_role: 'assistant' },
        orderKey: generateOrderKeyBetween(null, null)
      })
      .run()

    new BuiltinAssistantSeeder().run(dbh.db)

    const [agent] = dbh.db.select().from(agentTable).where(eq(agentTable.id, 'builtin-renamed')).all()
    expect(agent.name).toBe('我的智能体')
  })

  it('does not rename ordinary agents that happen to carry a stock name', () => {
    insertOrdinaryAgent()
    dbh.db.update(agentTable).set({ name: '默认小助手' }).where(eq(agentTable.id, 'ordinary-agent')).run()

    new BuiltinAssistantSeeder().run(dbh.db)

    const [agent] = dbh.db.select().from(agentTable).where(eq(agentTable.id, 'ordinary-agent')).all()
    expect(agent.name).toBe('默认小助手')
  })

  it('falls back to the shared display name when preferred system languages are unavailable', () => {
    vi.mocked(app.getPreferredSystemLanguages).mockImplementation(() => {
      throw new Error('preferred languages unavailable')
    })

    expect(() => new BuiltinAssistantSeeder().run(dbh.db)).not.toThrow()

    const [agent] = builtinAgents(dbh.db)
    expect(agent.name).toBe('雪浪工匠')
  })

  it('preserves an existing permission mode when the seeder reruns', () => {
    new BuiltinAssistantSeeder().run(dbh.db)
    const [assistant] = builtinAgents(dbh.db)
    dbh.db
      .update(agentTable)
      .set({ configuration: { ...assistant.configuration, permission_mode: 'default' } })
      .where(eq(agentTable.id, assistant.id))
      .run()
    dbh.db
      .insert(appStateTable)
      .values({ key: 'seed:cherryAssistant', value: { version: '1' } })
      .run()

    new SeedRunner(dbh.db).runAll([new BuiltinAssistantSeeder()])

    expect(builtinAgents(dbh.db)).toHaveLength(1)
    const [updated] = builtinAgents(dbh.db)
    expect(updated.configuration).toMatchObject({ permission_mode: 'default' })
    const [journal] = dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'seed:cherryAssistant')).all()
    expect(journal?.value).toMatchObject({ version: '7' })
  })

  it('adds the built-in 雪浪工匠 assistant after a version 1 skip in an existing library and journals the rollout', () => {
    insertOrdinaryAgent()
    dbh.db
      .insert(appStateTable)
      .values({ key: 'seed:cherryAssistant', value: { version: '1' } })
      .run()

    new SeedRunner(dbh.db).runAll([new BuiltinAssistantSeeder()])

    expect(dbh.db.select().from(agentTable).where(isNull(agentTable.deletedAt)).all()).toHaveLength(2)
    expect(builtinAgents(dbh.db)).toHaveLength(1)
    const [journal] = dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'seed:cherryAssistant')).all()
    expect(journal?.value).toMatchObject({ version: new BuiltinAssistantSeeder().version })
  })

  it('adds the built-in 雪浪工匠 assistant when only soft-deleted ordinary agents exist', () => {
    const ordinaryAgentId = insertOrdinaryAgent()
    dbh.db
      .update(agentTable)
      .set({ deletedAt: Date.UTC(2026, 0, 1) })
      .where(eq(agentTable.id, ordinaryAgentId))
      .run()

    new BuiltinAssistantSeeder().run(dbh.db)

    expect(dbh.db.select().from(agentTable).where(isNull(agentTable.deletedAt)).all()).toHaveLength(1)
    expect(builtinAgents(dbh.db)).toHaveLength(1)
  })

  it('adds the built-in 雪浪工匠 assistant when orphan sessions record prior library history', () => {
    const agentId = 'historical-agent'
    const sessionId = 'historical-session'

    dbh.db.transaction((tx) => {
      agentService.createAgentTx(tx, agentId, {
        id: agentId,
        type: 'claude-code',
        name: 'Historical Agent',
        description: '',
        instructions: 'Historical instructions',
        model: null,
        configuration: {}
      })
      const [workspace] = tx
        .insert(agentWorkspaceTable)
        .values({
          id: `${sessionId}-workspace`,
          name: 'system',
          path: '/system',
          type: AGENT_WORKSPACE_TYPE.SYSTEM,
          orderKey: generateOrderKeyBetween(null, null)
        })
        .returning()
        .all()
      tx.insert(agentSessionTable)
        .values({
          id: sessionId,
          agentId,
          name: '',
          workspaceId: workspace.id,
          orderKey: generateOrderKeyBetween(null, null)
        })
        .run()
      agentService.deleteAgentTx(tx, agentId)
    })

    const [orphan] = dbh.db.select().from(agentSessionTable).where(eq(agentSessionTable.id, sessionId)).all()
    expect(orphan?.agentId).toBeNull()

    new SeedRunner(dbh.db).runAll([new BuiltinAssistantSeeder()])

    expect(builtinAgents(dbh.db)).toHaveLength(1)
    expect(dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'seed:cherryAssistant')).all()).toHaveLength(
      1
    )
  })

  it('seeds after an unrelated seeder closes bootstrap with no prior library history', () => {
    const unrelatedSeeder: ISeeder = {
      name: 'unrelated',
      version: '1',
      description: 'Close the bootstrap window without creating agent history',
      run: vi.fn()
    }
    const runner = new SeedRunner(dbh.db)

    runner.runAll([unrelatedSeeder])
    runner.runAll([new BuiltinAssistantSeeder()])

    expect(builtinAgents(dbh.db)).toHaveLength(1)
    const [journal] = dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'seed:cherryAssistant')).all()
    expect(journal?.value).toMatchObject({ version: new BuiltinAssistantSeeder().version })
  })

  it('does not recreate a soft-deleted built-in assistant during the library-wide rollout', () => {
    const runner = new SeedRunner(dbh.db)
    new BuiltinAssistantSeeder().run(dbh.db)
    const [assistant] = builtinAgents(dbh.db)
    dbh.db
      .update(agentTable)
      .set({ deletedAt: Date.UTC(2026, 0, 1) })
      .where(eq(agentTable.id, assistant.id))
      .run()
    dbh.db
      .insert(appStateTable)
      .values({ key: 'seed:cherryAssistant', value: { version: '1' } })
      .run()

    runner.runAll([new BuiltinAssistantSeeder()])

    expect(dbh.db.select().from(agentTable).where(isNull(agentTable.deletedAt)).all()).toHaveLength(0)
    expect(builtinAgents(dbh.db)).toHaveLength(1)
    const [journal] = dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'seed:cherryAssistant')).all()
    expect(journal?.value).toMatchObject({ version: '7' })
  })

  it('falls back to a null model when the CherryAI default model is absent', () => {
    new BuiltinAssistantSeeder().run(dbh.db)

    const [agent] = builtinAgents(dbh.db)
    expect(agent.model).toBeNull()
  })

  it('creates an unbound assistant without provisioning the legacy model', () => {
    new SeedRunner(dbh.db).runAll([new LegacyDefaultModelSeeder(), new BuiltinAssistantSeeder()])

    const [model] = dbh.db
      .select()
      .from(userModelTable)
      .where(eq(userModelTable.id, CHERRYAI_DEFAULT_UNIQUE_MODEL_ID))
      .all()
    const [agent] = builtinAgents(dbh.db)
    expect(model).toBeUndefined()
    expect(agent.model).toBeNull()
  })
})
