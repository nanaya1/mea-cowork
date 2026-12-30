import { setupTestDatabase } from '@test-helpers/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { agentTable } from '@data/db/schemas/agent'
import { agentOfficialProfileTable, agentOfficialSnapshotTable } from '@data/db/schemas/officialEngineer'
import { agentService } from '@data/services/AgentService'
import { engineerStateStore } from '@main/enterprise/EngineerStateStore'
import { OfficialAgentService } from '@main/enterprise/OfficialAgentService'
import { PersonalResourceClient } from '@main/enterprise/PersonalResourceClient'

vi.mock('@main/enterprise/personalAccountRuntime', () => ({
  requirePersonalResourceSession: () => ({ assertCurrent: vi.fn() })
}))

describe('OfficialAgentService update rollback', () => {
  const dbh = setupTestDatabase()
  const service = new OfficialAgentService()
  const oldHash = 'd'.repeat(64)
  const newHash = 'e'.repeat(64)
  const oldSnapshotId = `4001:1.0.0:${oldHash}`

  beforeEach(() => {
    dbh.db
      .insert(agentTable)
      .values({
        id: 'rollback-agent',
        type: 'claude-code',
        name: '旧工程师',
        description: '旧描述',
        instructions: '旧提示词',
        configuration: { engineer: { source: 'official', officialId: 4001, version: '1.0.0' } },
        model: null,
        orderKey: 'a'
      })
      .run()
    dbh.db
      .insert(agentOfficialSnapshotTable)
      .values({
        id: oldSnapshotId,
        officialId: 4001,
        version: '1.0.0',
        contentHash: oldHash,
        payload: {
          id: 4001,
          version: '1.0.0',
          contentHash: oldHash,
          name: '旧工程师',
          description: '旧描述',
          recruitCount: 1,
          guideQuestions: [],
          skills: [],
          connectors: [],
          instructions: '旧提示词'
        }
      })
      .run()
    dbh.db
      .insert(agentOfficialProfileTable)
      .values({
        agentId: 'rollback-agent',
        officialId: 4001,
        currentVersion: '1.0.0',
        currentContentHash: oldHash,
        currentSnapshotId: oldSnapshotId,
        isEnabled: true,
        removed: false
      })
      .run()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    application.get('DbService').withWriteTx((tx) => {
      tx.delete(agentOfficialProfileTable).run()
      tx.delete(agentOfficialSnapshotTable).run()
      tx.delete(agentTable).run()
    })
  })

  it('restores the previous Agent and profile when applying the new snapshot fails', async () => {
    const remote = {
      snapshot: {
        id: 4001,
        version: '1.1.0',
        contentHash: newHash,
        name: '新工程师',
        description: '新描述',
        recruitCount: 1,
        guideQuestions: [],
        skills: [],
        connectors: [],
        instructions: '新提示词'
      },
      contentHash: newHash,
      recruitCount: 1,
      counted: false
    }
    vi.spyOn(PersonalResourceClient.prototype, 'updateEngineer').mockResolvedValue(remote)
    vi.spyOn(engineerStateStore, 'replaceBindings').mockImplementation(() => {
      throw new Error('模拟绑定失败')
    })

    await expect(
      service.update({
        id: 4001,
        version: '1.0.0',
        contentHash: oldHash,
        targetVersion: '1.1.0',
        targetContentHash: newHash
      })
    ).rejects.toThrow('模拟绑定失败')

    expect(agentService.getAgent('rollback-agent')).toMatchObject({
      name: '旧工程师',
      description: '旧描述',
      instructions: '旧提示词'
    })
    expect(engineerStateStore.getProfile(4001)).toMatchObject({
      agentId: 'rollback-agent',
      currentVersion: '1.0.0',
      currentContentHash: oldHash,
      currentSnapshotId: oldSnapshotId
    })
  })

  it('does not download bound Skills during an Engineer version check', async () => {
    vi.spyOn(PersonalResourceClient.prototype, 'checkEngineerVersions').mockResolvedValue({
      items: [
        {
          id: 4001,
          version: '1.0.0',
          contentHash: oldHash,
          marketStatus: 'published',
          latestVersion: '1.0.0',
          updateAvailable: false,
          canRun: true,
          blockedBy: []
        }
      ]
    })
    const syncSkills = vi.spyOn(service, 'syncSkillsForAgent')

    await service.checkUpdates()

    expect(syncSkills).not.toHaveBeenCalled()
  })
})
