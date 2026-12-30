import { setupTestDatabase } from '@test-helpers/db'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { application } from '@application'
import { agentTable } from '@data/db/schemas/agent'
import { agentGlobalSkillTable } from '@data/db/schemas/agentGlobalSkill'
import { mcpServerTable } from '@data/db/schemas/mcpServer'
import {
  agentOfficialConnectorBindingTable,
  agentOfficialProfileTable,
  agentOfficialSkillBindingTable,
  agentOfficialSkillRuntimeTable,
  agentOfficialSnapshotTable
} from '@data/db/schemas/officialEngineer'
import { EngineerStateStore } from '@main/enterprise/EngineerStateStore'

const profile = {
  agentId: 'agent-1',
  officialId: 1001,
  source: 'official' as const,
  currentVersion: '1.0.0',
  currentContentHash: 'a'.repeat(64),
  currentSnapshotId: '1001:1.0.0:' + 'a'.repeat(64),
  isEnabled: true,
  latestVersion: '1.0.0',
  updateAvailable: false,
  marketStatus: 'published' as const,
  lastCheckedAt: 1,
  removed: false
}

const snapshot = {
  id: 1001,
  version: '1.0.0',
  contentHash: 'a'.repeat(64),
  name: '工程师',
  description: '测试工程师',
  recruitCount: 1,
  guideQuestions: [],
  skills: [],
  connectors: [],
  instructions: '完成测试任务'
}

describe('EngineerStateStore', () => {
  const dbh = setupTestDatabase()
  let store: EngineerStateStore

  beforeEach(() => {
    store = new EngineerStateStore()
    dbh.db
      .insert(agentTable)
      .values({
        id: 'agent-1',
        type: 'claude-code',
        name: '测试工程师',
        description: '',
        instructions: '',
        model: null,
        orderKey: 'a'
      })
      .run()
  })

  afterEach(() => {
    application.get('DbService').withWriteTx((tx) => {
      tx.delete(agentOfficialProfileTable).run()
      tx.delete(agentOfficialSkillBindingTable).run()
      tx.delete(agentOfficialSkillRuntimeTable).run()
      tx.delete(agentOfficialConnectorBindingTable).run()
      tx.delete(agentOfficialSnapshotTable).run()
      tx.delete(agentGlobalSkillTable).run()
      tx.delete(mcpServerTable).run()
      tx.delete(agentTable).run()
    })
  })

  it('按官方工程师编号读写 profile，并持久化到 SQLite', () => {
    const snapshotId = store.saveSnapshot(snapshot)
    store.upsertProfile({ ...profile, currentSnapshotId: snapshotId })

    expect(store.listProfiles()).toEqual([{ ...profile, currentSnapshotId: snapshotId }])
    expect(store.getProfile(1001)?.agentId).toBe('agent-1')
    expect(store.getProfileByAgentId('agent-1')?.currentVersion).toBe('1.0.0')
    expect(dbh.db.select().from(agentOfficialProfileTable).all()).toHaveLength(1)
  })

  it('保存不可变快照并在新实例中恢复', () => {
    const storeId = store.saveSnapshot(snapshot)
    expect(storeId).toBe(`1001:1.0.0:${'a'.repeat(64)}`)
    expect(new EngineerStateStore().getSnapshot(storeId)).toEqual(snapshot)
    expect(dbh.db.select().from(agentOfficialSnapshotTable).all()).toHaveLength(1)
  })

  it('允许同一官方工程师在重新招募后关联新的本地 Agent', () => {
    const snapshotId = store.saveSnapshot(snapshot)
    store.upsertProfile({ ...profile, currentSnapshotId: snapshotId })
    dbh.db
      .insert(agentTable)
      .values({
        id: 'agent-2',
        type: 'claude-code',
        name: '重新招募工程师',
        description: '',
        instructions: '',
        model: null,
        orderKey: 'b'
      })
      .run()
    store.upsertProfile({ ...profile, agentId: 'agent-2', currentSnapshotId: snapshotId })
    expect(store.getProfileByAgentId('agent-2')?.officialId).toBe(1001)
    expect(store.getProfileByAgentId('agent-1')).toBeUndefined()
  })

  it('保存技能和连接器绑定，并支持移除 profile', () => {
    const snapshotId = store.saveSnapshot(snapshot)
    store.upsertProfile({ ...profile, currentSnapshotId: snapshotId })
    dbh.db
      .insert(agentGlobalSkillTable)
      .values({
        id: 'skill-1',
        name: 'skill',
        folderName: 'skill',
        source: 'cowork-engineer',
        contentHash: 'f'.repeat(64),
        isEnabled: true
      })
      .run()
    dbh.db.insert(mcpServerTable).values({ id: 'mcp-1', name: '连接器', isActive: true, isTrusted: true }).run()
    store.replaceBindings(
      'agent-1',
      snapshotId,
      [{ officialSkillId: 11, skillId: 'skill-1', version: '1.0.0', contentHash: 'f'.repeat(64), isEnabled: true }],
      [{ officialConnectorId: 12, mcpServerId: 'mcp-1', version: '1.0.0', isEnabled: true }]
    )
    expect(dbh.db.select().from(agentOfficialSkillBindingTable).all()).toHaveLength(1)
    expect(dbh.db.select().from(agentOfficialConnectorBindingTable).all()).toHaveLength(1)
    store.removeProfile(1001)
    expect(store.getProfile(1001)).toBeUndefined()
  })

  it('keeps mutable runtime Skill resolution separate from immutable snapshot bindings', () => {
    const snapshotId = store.saveSnapshot(snapshot)
    store.upsertProfile({ ...profile, currentSnapshotId: snapshotId })
    dbh.db
      .insert(agentGlobalSkillTable)
      .values({
        id: 'runtime-skill-1',
        name: 'skill',
        folderName: 'runtime-skill',
        source: 'local',
        contentHash: 'f'.repeat(64),
        isEnabled: true
      })
      .run()
    store.replaceRuntimeSkills('agent-1', [
      {
        officialSkillId: 11,
        skillId: 'runtime-skill-1',
        version: '2.0.0',
        contentHash: 'f'.repeat(64),
        isEnabled: true
      }
    ])
    expect(store.getRuntimeSkills('agent-1')).toMatchObject([
      expect.objectContaining({ officialSkillId: 11, version: '2.0.0', isEnabled: true })
    ])
    expect(dbh.db.select().from(agentOfficialSkillBindingTable).all()).toHaveLength(0)
  })
})
