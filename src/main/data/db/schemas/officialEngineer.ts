import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import type { EngineerSnapshot } from '@shared/data/types/officialEngineer'

import { createUpdateTimestamps, uuidPrimaryKey } from './_columnHelpers'
import { agentTable } from './agent'
import { agentGlobalSkillTable } from './agentGlobalSkill'
import { mcpServerTable } from './mcpServer'

/** Immutable server snapshot used by an official Engineer Agent. */
export const agentOfficialSnapshotTable = sqliteTable(
  'agent_official_snapshot',
  {
    id: text().primaryKey(),
    officialId: integer('official_id').notNull(),
    version: text().notNull(),
    contentHash: text('content_hash').notNull(),
    payload: text({ mode: 'json' }).$type<EngineerSnapshot>().notNull(),
    ...createUpdateTimestamps
  },
  (t) => [
    uniqueIndex('agent_official_snapshot_identity_uq').on(t.officialId, t.version, t.contentHash),
    index('agent_official_snapshot_official_idx').on(t.officialId)
  ]
)

/** Current official identity attached to a local Cherry Agent. */
export const agentOfficialProfileTable = sqliteTable(
  'agent_official_profile',
  {
    agentId: text('agent_id')
      .primaryKey()
      .references(() => agentTable.id, { onDelete: 'cascade' }),
    officialId: integer('official_id').notNull(),
    source: text().notNull().default('official'),
    currentVersion: text('current_version').notNull(),
    currentContentHash: text('current_content_hash').notNull(),
    currentSnapshotId: text('current_snapshot_id')
      .notNull()
      .references(() => agentOfficialSnapshotTable.id, { onDelete: 'restrict' }),
    isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(true),
    lastCheckedAt: integer('last_checked_at'),
    marketStatus: text('market_status'),
    latestVersion: text('latest_version'),
    updateAvailable: integer('update_available', { mode: 'boolean' }),
    removed: integer({ mode: 'boolean' }).notNull().default(false),
    ...createUpdateTimestamps
  },
  (t) => [
    uniqueIndex('agent_official_profile_official_id_uq').on(t.officialId),
    index('agent_official_profile_enabled_idx').on(t.isEnabled),
    index('agent_official_profile_update_idx').on(t.updateAvailable)
  ]
)

/** Skill artifact identity bound to an official snapshot. */
export const agentOfficialSkillBindingTable = sqliteTable(
  'agent_official_skill_binding',
  {
    id: uuidPrimaryKey(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agentTable.id, { onDelete: 'cascade' }),
    snapshotId: text('snapshot_id')
      .notNull()
      .references(() => agentOfficialSnapshotTable.id, { onDelete: 'cascade' }),
    officialSkillId: integer('official_skill_id').notNull(),
    skillId: text('skill_id')
      .notNull()
      .references(() => agentGlobalSkillTable.id, { onDelete: 'cascade' }),
    version: text().notNull(),
    contentHash: text('content_hash').notNull(),
    isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(true),
    ...createUpdateTimestamps
  },
  (t) => [
    uniqueIndex('agent_official_skill_binding_identity_uq').on(t.agentId, t.snapshotId, t.officialSkillId),
    index('agent_official_skill_binding_agent_idx').on(t.agentId),
    index('agent_official_skill_binding_snapshot_idx').on(t.snapshotId)
  ]
)

/** Current Skill resolution for an official Engineer.
 *
 * Snapshot bindings remain immutable for session/audit history. This table is
 * deliberately mutable so a server-side Skill release can be installed and
 * used by the Engineer without changing its Engineer version or snapshot.
 */
export const agentOfficialSkillRuntimeTable = sqliteTable(
  'agent_official_skill_runtime',
  {
    id: uuidPrimaryKey(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agentTable.id, { onDelete: 'cascade' }),
    officialSkillId: integer('official_skill_id').notNull(),
    skillId: text('skill_id')
      .notNull()
      .references(() => agentGlobalSkillTable.id, { onDelete: 'cascade' }),
    version: text().notNull(),
    contentHash: text('content_hash').notNull(),
    isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(true),
    lastSyncedAt: integer('last_synced_at').notNull(),
    ...createUpdateTimestamps
  },
  (t) => [
    uniqueIndex('agent_official_skill_runtime_identity_uq').on(t.agentId, t.officialSkillId),
    index('agent_official_skill_runtime_agent_idx').on(t.agentId),
    index('agent_official_skill_runtime_skill_idx').on(t.skillId)
  ]
)

/** MCP connector identity bound to an official snapshot. */
export const agentOfficialConnectorBindingTable = sqliteTable(
  'agent_official_connector_binding',
  {
    id: uuidPrimaryKey(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agentTable.id, { onDelete: 'cascade' }),
    snapshotId: text('snapshot_id')
      .notNull()
      .references(() => agentOfficialSnapshotTable.id, { onDelete: 'cascade' }),
    officialConnectorId: integer('official_connector_id').notNull(),
    mcpServerId: text('mcp_server_id')
      .notNull()
      .references(() => mcpServerTable.id, { onDelete: 'cascade' }),
    version: text().notNull(),
    isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(false),
    ...createUpdateTimestamps
  },
  (t) => [
    uniqueIndex('agent_official_connector_binding_identity_uq').on(t.agentId, t.snapshotId, t.officialConnectorId),
    index('agent_official_connector_binding_agent_idx').on(t.agentId),
    index('agent_official_connector_binding_snapshot_idx').on(t.snapshotId)
  ]
)

export type AgentOfficialSnapshotRow = typeof agentOfficialSnapshotTable.$inferSelect
export type InsertAgentOfficialSnapshotRow = typeof agentOfficialSnapshotTable.$inferInsert
export type AgentOfficialProfileRow = typeof agentOfficialProfileTable.$inferSelect
export type InsertAgentOfficialProfileRow = typeof agentOfficialProfileTable.$inferInsert
export type AgentOfficialSkillBindingRow = typeof agentOfficialSkillBindingTable.$inferSelect
export type InsertAgentOfficialSkillBindingRow = typeof agentOfficialSkillBindingTable.$inferInsert
export type AgentOfficialSkillRuntimeRow = typeof agentOfficialSkillRuntimeTable.$inferSelect
export type InsertAgentOfficialSkillRuntimeRow = typeof agentOfficialSkillRuntimeTable.$inferInsert
export type AgentOfficialConnectorBindingRow = typeof agentOfficialConnectorBindingTable.$inferSelect
export type InsertAgentOfficialConnectorBindingRow = typeof agentOfficialConnectorBindingTable.$inferInsert
