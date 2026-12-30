import path from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import { afterEach, beforeEach, describe, expect, it, type Mock } from 'vitest'

import { application } from '@application'
import { agentTable } from '@data/db/schemas/agent'
import { agentSessionTable } from '@data/db/schemas/agentSession'
import { agentOfficialProfileTable, agentOfficialSnapshotTable } from '@data/db/schemas/officialEngineer'
import { agentSessionService } from '@data/services/AgentSessionService'
import { agentWorkspaceService } from '@data/services/AgentWorkspaceService'

describe('official engineer session snapshot binding', () => {
  const dbh = setupTestDatabase()
  const snapshotId = '2001:1.0.0:' + 'b'.repeat(64)

  beforeEach(() => {
    ;(application.get('DbService').withWriteTx as Mock).mockImplementation((fn) => dbh.db.transaction(fn as never))
    dbh.db
      .insert(agentTable)
      .values({
        id: 'official-agent-1',
        type: 'claude-code',
        name: '官方工程师',
        instructions: '完成任务',
        model: null,
        orderKey: 'a0'
      })
      .run()
    dbh.db
      .insert(agentOfficialSnapshotTable)
      .values({
        id: snapshotId,
        officialId: 2001,
        version: '1.0.0',
        contentHash: 'b'.repeat(64),
        payload: {
          id: 2001,
          version: '1.0.0',
          contentHash: 'b'.repeat(64),
          name: '官方工程师',
          description: '',
          recruitCount: 0,
          guideQuestions: [],
          skills: [],
          connectors: [],
          instructions: '完成任务'
        }
      })
      .run()
    dbh.db
      .insert(agentOfficialProfileTable)
      .values({
        agentId: 'official-agent-1',
        officialId: 2001,
        currentVersion: '1.0.0',
        currentContentHash: 'b'.repeat(64),
        currentSnapshotId: snapshotId,
        isEnabled: true,
        removed: false
      })
      .run()
  })

  afterEach(() => {
    ;(application.get('DbService').withWriteTx as Mock).mockReset()
  })

  it('creates a session with the current official snapshot automatically', () => {
    const workspace = dbh.db.transaction((tx) =>
      agentWorkspaceService.findOrCreateByPathTx(tx, path.join('/tmp', 'official-engineer-session'))
    )
    const session = agentSessionService.create({
      agentId: 'official-agent-1',
      name: '',
      workspace: { type: 'user', workspaceId: workspace.id }
    })

    expect(session.officialSnapshotId).toBe(snapshotId)
    expect(
      dbh.db.select({ snapshotId: agentSessionTable.officialSnapshotId }).from(agentSessionTable).get()?.snapshotId
    ).toBe(snapshotId)
  })
})
