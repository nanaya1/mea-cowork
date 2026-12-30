import { and, eq } from 'drizzle-orm'

import { application } from '@application'
import {
  agentOfficialProfileTable,
  agentOfficialConnectorBindingTable,
  agentOfficialSkillBindingTable,
  agentOfficialSkillRuntimeTable,
  agentOfficialSnapshotTable,
  type AgentOfficialProfileRow,
  type AgentOfficialSkillBindingRow,
  type AgentOfficialSnapshotRow,
  type AgentOfficialSkillRuntimeRow,
  type InsertAgentOfficialSnapshotRow
} from '@data/db/schemas/officialEngineer'
import type { DbOrTx } from '@data/db/types'
import type { EngineerLocalProfile, EngineerSnapshot } from '@shared/data/types/officialEngineer'

function toProfile(row: AgentOfficialProfileRow): EngineerLocalProfile {
  return {
    agentId: row.agentId,
    officialId: row.officialId,
    source: row.source === 'official' ? 'official' : undefined,
    currentVersion: row.currentVersion,
    currentContentHash: row.currentContentHash,
    currentSnapshotId: row.currentSnapshotId,
    isEnabled: row.isEnabled,
    latestVersion: row.latestVersion ?? undefined,
    updateAvailable: row.updateAvailable ?? undefined,
    marketStatus: row.marketStatus === 'published' || row.marketStatus === 'unavailable' ? row.marketStatus : undefined,
    lastCheckedAt: row.lastCheckedAt ?? undefined,
    removed: row.removed
  }
}

function toSnapshot(row: AgentOfficialSnapshotRow): EngineerSnapshot {
  return row.payload
}

function profileValues(profile: EngineerLocalProfile) {
  return {
    agentId: profile.agentId,
    officialId: profile.officialId,
    source: profile.source ?? 'official',
    currentVersion: profile.currentVersion,
    currentContentHash: profile.currentContentHash,
    currentSnapshotId: profile.currentSnapshotId,
    isEnabled: profile.isEnabled,
    lastCheckedAt: profile.lastCheckedAt ?? null,
    latestVersion: profile.latestVersion ?? null,
    marketStatus: profile.marketStatus ?? null,
    updateAvailable: profile.updateAvailable ?? null,
    removed: profile.removed ?? false
  }
}

export class EngineerStateStore {
  private db() {
    return application.get('DbService').getDb()
  }

  private withWriteTx<T>(callback: (tx: DbOrTx) => T): T {
    // The callback receives and exclusively uses the transaction handle for all writes.
    // oxlint-disable-next-line tx-boundary/no-ambient-db-in-tx -- DbService is only used to open the caller-owned transaction.
    return application.get('DbService').withWriteTx(callback)
  }

  listProfiles(): EngineerLocalProfile[] {
    return this.db().select().from(agentOfficialProfileTable).all().map(toProfile)
  }

  getProfile(officialId: number): EngineerLocalProfile | undefined {
    const row = this.db()
      .select()
      .from(agentOfficialProfileTable)
      .where(eq(agentOfficialProfileTable.officialId, officialId))
      .limit(1)
      .get()
    return row ? toProfile(row) : undefined
  }

  getProfileByAgentId(agentId: string): EngineerLocalProfile | undefined {
    const row = this.db()
      .select()
      .from(agentOfficialProfileTable)
      .where(eq(agentOfficialProfileTable.agentId, agentId))
      .limit(1)
      .get()
    return row ? toProfile(row) : undefined
  }

  upsertProfile(profile: EngineerLocalProfile): void {
    this.withWriteTx((tx) => {
      const existing = tx
        .select({ agentId: agentOfficialProfileTable.agentId })
        .from(agentOfficialProfileTable)
        .where(eq(agentOfficialProfileTable.officialId, profile.officialId))
        .limit(1)
        .get()
      const values = profileValues(profile)
      if (existing) {
        tx.update(agentOfficialProfileTable)
          .set({ ...values, agentId: profile.agentId, updatedAt: Date.now() })
          .where(eq(agentOfficialProfileTable.agentId, existing.agentId))
          .run()
      } else {
        tx.insert(agentOfficialProfileTable).values(values).run()
      }
    })
  }

  removeProfile(officialId: number): void {
    this.withWriteTx((tx) => {
      tx.delete(agentOfficialProfileTable).where(eq(agentOfficialProfileTable.officialId, officialId)).run()
    })
  }

  saveSnapshot(snapshot: EngineerSnapshot): string {
    const contentHash = snapshot.contentHash
    if (!contentHash) throw new Error('官方工程师快照缺少 contentHash')
    const id = `${snapshot.id}:${snapshot.version}:${contentHash}`
    this.withWriteTx((tx) => {
      const values: InsertAgentOfficialSnapshotRow = {
        id,
        officialId: snapshot.id,
        version: snapshot.version,
        contentHash,
        payload: snapshot
      }
      tx.insert(agentOfficialSnapshotTable)
        .values(values)
        .onConflictDoNothing({ target: agentOfficialSnapshotTable.id })
        .run()
    })
    return id
  }

  getSnapshot(snapshotId: string): EngineerSnapshot | undefined {
    const row = this.db()
      .select()
      .from(agentOfficialSnapshotTable)
      .where(eq(agentOfficialSnapshotTable.id, snapshotId))
      .limit(1)
      .get()
    return row ? toSnapshot(row) : undefined
  }

  replaceBindings(
    agentId: string,
    snapshotId: string,
    skills: Array<{
      officialSkillId: number
      skillId: string
      version: string
      contentHash: string
      isEnabled: boolean
    }>,
    connectors: Array<{ officialConnectorId: number; mcpServerId: string; version: string; isEnabled: boolean }>
  ): void {
    this.withWriteTx((tx) => {
      tx.delete(agentOfficialSkillBindingTable)
        .where(
          and(
            eq(agentOfficialSkillBindingTable.agentId, agentId),
            eq(agentOfficialSkillBindingTable.snapshotId, snapshotId)
          )
        )
        .run()
      tx.delete(agentOfficialConnectorBindingTable)
        .where(
          and(
            eq(agentOfficialConnectorBindingTable.agentId, agentId),
            eq(agentOfficialConnectorBindingTable.snapshotId, snapshotId)
          )
        )
        .run()
      if (skills.length > 0) {
        tx.insert(agentOfficialSkillBindingTable)
          .values(skills.map((skill) => ({ agentId, snapshotId, ...skill })))
          .run()
      }
      if (connectors.length > 0) {
        tx.insert(agentOfficialConnectorBindingTable)
          .values(connectors.map((connector) => ({ agentId, snapshotId, ...connector })))
          .run()
      }
    })
  }

  getRuntimeSkills(agentId: string): AgentOfficialSkillRuntimeRow[] {
    return this.db()
      .select()
      .from(agentOfficialSkillRuntimeTable)
      .where(eq(agentOfficialSkillRuntimeTable.agentId, agentId))
      .all()
  }

  getSkillBindings(agentId: string, snapshotId: string): AgentOfficialSkillBindingRow[] {
    return this.db()
      .select()
      .from(agentOfficialSkillBindingTable)
      .where(
        and(
          eq(agentOfficialSkillBindingTable.agentId, agentId),
          eq(agentOfficialSkillBindingTable.snapshotId, snapshotId)
        )
      )
      .all()
  }

  replaceRuntimeSkills(
    agentId: string,
    skills: Array<{
      officialSkillId: number
      skillId: string
      version: string
      contentHash: string
      isEnabled: boolean
      lastSyncedAt?: number
    }>
  ): void {
    const lastSyncedAt = Date.now()
    this.withWriteTx((tx) => {
      tx.delete(agentOfficialSkillRuntimeTable).where(eq(agentOfficialSkillRuntimeTable.agentId, agentId)).run()
      if (skills.length === 0) return
      tx.insert(agentOfficialSkillRuntimeTable)
        .values(
          skills.map((skill) => ({
            agentId,
            officialSkillId: skill.officialSkillId,
            skillId: skill.skillId,
            version: skill.version,
            contentHash: skill.contentHash,
            isEnabled: skill.isEnabled,
            lastSyncedAt: skill.lastSyncedAt ?? lastSyncedAt
          }))
        )
        .run()
    })
  }
}

export const engineerStateStore = new EngineerStateStore()
