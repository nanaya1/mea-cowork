import { sql } from 'drizzle-orm'
// The one sanctioned call site: this module is what wraps migrate() in the foreign-key
// handling that the ban points every other caller to.
// oxlint-disable-next-line no-restricted-imports
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'

import { CUSTOM_SQL_STATEMENTS } from './customSqls'
import { repairLegacyAgentSessionTrees } from './repairLegacyAgentSessionTrees'
import type { DbType } from './types'

// Journal timestamp of the published 0031_busy_spot migration.
const REMOTE_KNOWLEDGE_MIGRATION_TIME = 1789799717306
const REMOTE_KNOWLEDGE_SCHEMA_REPAIR_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS \`agent_remote_knowledge_base\` (
    \`agent_id\` text NOT NULL,
    \`remote_base_id\` text NOT NULL,
    \`created_at\` integer NOT NULL,
    \`updated_at\` integer NOT NULL,
    PRIMARY KEY(\`agent_id\`, \`remote_base_id\`),
    FOREIGN KEY (\`agent_id\`) REFERENCES \`agent\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE TABLE IF NOT EXISTS \`assistant_remote_knowledge_base\` (
    \`assistant_id\` text NOT NULL,
    \`remote_base_id\` text NOT NULL,
    \`created_at\` integer NOT NULL,
    \`updated_at\` integer NOT NULL,
    PRIMARY KEY(\`assistant_id\`, \`remote_base_id\`),
    FOREIGN KEY (\`assistant_id\`) REFERENCES \`assistant\`(\`id\`) ON UPDATE no action ON DELETE cascade
  )`,
  `CREATE TABLE IF NOT EXISTS \`remote_knowledge_service\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`name\` text NOT NULL,
    \`base_url\` text NOT NULL,
    \`auth_type\` text DEFAULT 'bearer' NOT NULL,
    \`api_key_encrypted\` text,
    \`headers\` text,
    \`timeout_ms\` integer DEFAULT 30000 NOT NULL,
    \`enabled\` integer DEFAULT true NOT NULL,
    \`created_at\` integer NOT NULL,
    \`updated_at\` integer NOT NULL,
    CONSTRAINT "remote_knowledge_service_auth_type_check" CHECK("remote_knowledge_service"."auth_type" IN ('bearer', 'api_key', 'oauth2'))
  )`
] as const

/**
 * Apply drizzle migrations, then the custom SQL drizzle cannot manage
 * (FTS5 virtual tables, triggers — all idempotent, see customSqls.ts).
 *
 * Pure function over an injected connection so all three consumers share one
 * migration path: DbService.onInit (live DB), the test harness (throwaway DB),
 * and the backup restore pipeline (detached work.sqlite migrate-forward).
 */
export function runMigrations(db: DbType, migrationsFolder: string) {
  const repairedEdges = repairLegacyAgentSessionTrees(db, migrationsFolder)

  // SQLite ignores foreign_keys changes inside Drizzle's transaction. Disable it first
  // so dropping a rebuilt parent table cannot cascade-delete its children.
  const enforced = isForeignKeysEnforced(db)
  db.run(sql.raw('PRAGMA foreign_keys = OFF'))
  try {
    migrate(db, { migrationsFolder })
  } finally {
    db.run(sql.raw(`PRAGMA foreign_keys = ${enforced ? 'ON' : 'OFF'}`))
  }

  // Report dangling references without preventing the user from opening their database.
  const violations = enforced ? db.all(sql.raw('PRAGMA foreign_key_check')) : []

  // MEA:remote-knowledge-schema-repair Repair databases whose migration cursor skipped 0031_busy_spot.
  const [{ cursor }] = db.all<{ cursor: number | null }>(
    sql`SELECT MAX(created_at) AS cursor FROM __drizzle_migrations`
  )
  if (cursor !== null && cursor >= REMOTE_KNOWLEDGE_MIGRATION_TIME) {
    for (const statement of REMOTE_KNOWLEDGE_SCHEMA_REPAIR_STATEMENTS) {
      db.run(sql.raw(statement))
    }
  }

  for (const statement of CUSTOM_SQL_STATEMENTS) {
    db.run(sql.raw(statement))
  }
  return { repairedEdges, violations }
}

function isForeignKeysEnforced(db: DbType): boolean {
  const rows = db.all<{ foreign_keys?: number }>(sql.raw('PRAGMA foreign_keys'))
  return Number(rows[0]?.foreign_keys ?? 0) === 1
}
