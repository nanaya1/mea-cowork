import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readdir, rename, unlink } from 'node:fs/promises'
import path from 'node:path'

import { application } from '@application'
import { loggerService } from '@logger'
import {
  agentDataDirectoryPath,
  assertAgentStoragePath,
  ensureAgentStorageDirectory
} from '@main/ai/agents/agentDataDirectory'
import { withAgentMemoryFileLock } from '@main/ai/agents/agentMemoryFileLock'
import { PERSONAL_MEMORY_FILES, type PersonalMemoryFileKey } from '@shared/ai/personalMemoryFiles'
import type { PersonalMemoryRecord } from '@shared/data/preference/preferenceTypes'

const logger = loggerService.withContext('AgentPersonalMemory')
const PERSONAL_MEMORY_DIR = ['memory', 'personal'] as const
const MIGRATION_MARKER = '.migration-v1'

export type PersonalMemoryFile = {
  key: PersonalMemoryFileKey
  name: string
  path: string
  content: string
  version: string
  exists: boolean
}

function versionOf(stats: { size: number; mtimeMs: number } | undefined): string {
  return stats ? `${stats.size}:${stats.mtimeMs}` : 'missing'
}

async function lstatIfExists(filePath: string) {
  return lstat(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
}

async function resolveFile(dir: string, name: string): Promise<string> {
  const exact = path.join(dir, name)
  const exactStat = await lstatIfExists(exact)
  if (exactStat) {
    if (!exactStat.isFile() || exactStat.isSymbolicLink())
      throw new Error(`Personal memory file must be regular: ${exact}`)
    return exact
  }
  const entries = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const match = entries.find((entry) => entry.toLowerCase() === name.toLowerCase())
  if (!match) return exact
  const matched = path.join(dir, match)
  const matchedStat = await lstat(matched)
  if (!matchedStat.isFile() || matchedStat.isSymbolicLink())
    throw new Error(`Personal memory file must be regular: ${matched}`)
  return matched
}

async function personalDirectory(root: string, agentId: string): Promise<{ root: string; directory: string }> {
  const directory = agentDataDirectoryPath(root, agentId)
  const personal = path.join(directory, ...PERSONAL_MEMORY_DIR)
  await ensureAgentStorageDirectory(root, directory)
  await ensureAgentStorageDirectory(root, path.join(directory, 'memory'))
  await ensureAgentStorageDirectory(root, personal)
  await assertAgentStoragePath(root, personal)
  return { root, directory: personal }
}

function markerPath(directory: string) {
  return path.join(directory, MIGRATION_MARKER)
}

function renderRecord(record: PersonalMemoryRecord): string {
  return `<!-- personal-memory-id: ${record.id} -->\n- ${record.text.trim()}\n`
}

function hasRecord(content: string, record: PersonalMemoryRecord): boolean {
  return content.includes(`personal-memory-id: ${record.id}`)
}

export async function migratePersonalMemory(agentId: string, agentDirectory: string): Promise<void> {
  const root = application.getPath('feature.agents.data')
  const { directory } = await personalDirectory(root, agentId)
  const marker = markerPath(directory)
  if (await lstatIfExists(marker)) return

  const preferenceService = application.getExisting('PreferenceService')
  if (!preferenceService) return
  const legacy = preferenceService.get('agent.personal_memory.store')
  if (!legacy) return
  const records = legacy.engineers?.[agentId]?.items ?? []
  for (const file of PERSONAL_MEMORY_FILES) {
    const target = await resolveFile(directory, file.fileName)
    await withAgentMemoryFileLock(target, async () => {
      let content = ''
      const existing = await lstatIfExists(target)
      if (existing)
        content = await open(target, constants.O_RDONLY).then(async (handle) => {
          try {
            return await handle.readFile('utf8')
          } finally {
            await handle.close()
          }
        })
      const additions = records
        .filter((record) => record.kind === file.key)
        .filter((record) => !hasRecord(content, record))
        .map(renderRecord)
        .join('')
      if (!additions) return
      const temp = path.join(directory, `.${file.fileName}.${randomUUID()}.tmp`)
      try {
        await open(temp, 'wx', 0o600).then(async (handle) => {
          try {
            await handle.writeFile(`${content}${content && !content.endsWith('\n') ? '\n' : ''}${additions}`, 'utf8')
          } finally {
            await handle.close()
          }
        })
        await rename(temp, target)
      } finally {
        await unlink(temp).catch(() => undefined)
      }
    })
  }

  await open(marker, 'wx', 0o600)
    .then(async (handle) => {
      await handle.writeFile('1', 'utf8')
      await handle.close()
    })
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error
    })
  logger.info('Migrated personal memory to Markdown files', { agentId, agentDirectory })
}

export async function readPersonalMemoryFiles(agentId: string, agentDirectory: string): Promise<PersonalMemoryFile[]> {
  const root = application.getPath('feature.agents.data')
  await migratePersonalMemory(agentId, agentDirectory)
  const { directory } = await personalDirectory(root, agentId)
  return Promise.all(
    PERSONAL_MEMORY_FILES.map(async (file) => {
      const filePath = await resolveFile(directory, file.fileName)
      const stats = await lstatIfExists(filePath)
      const content = stats
        ? await open(filePath, constants.O_RDONLY).then(async (handle) => {
            try {
              return await handle.readFile('utf8')
            } finally {
              await handle.close()
            }
          })
        : ''
      return {
        key: file.key,
        name: file.fileName,
        path: filePath,
        content,
        version: versionOf(stats),
        exists: Boolean(stats)
      }
    })
  )
}

export async function writePersonalMemoryFile(
  agentId: string,
  agentDirectory: string,
  key: PersonalMemoryFileKey,
  content: string,
  expectedVersion: string
): Promise<PersonalMemoryFile> {
  const root = application.getPath('feature.agents.data')
  await migratePersonalMemory(agentId, agentDirectory)
  const { directory } = await personalDirectory(root, agentId)
  const file = PERSONAL_MEMORY_FILES.find((candidate) => candidate.key === key)!
  const filePath = await resolveFile(directory, file.fileName)
  return withAgentMemoryFileLock(filePath, async () => {
    const current = await lstatIfExists(filePath)
    if (versionOf(current) !== expectedVersion) throw new Error('AGENT_PERSONAL_MEMORY_CONFLICT')
    const temp = path.join(directory, `.${file.fileName}.${randomUUID()}.tmp`)
    await open(temp, 'wx', 0o600).then(async (handle) => {
      try {
        await handle.writeFile(content, 'utf8')
      } finally {
        await handle.close()
      }
    })
    try {
      await rename(temp, filePath)
    } finally {
      await unlink(temp).catch(() => undefined)
    }
    const updated = await lstat(filePath)
    return { key, name: file.fileName, path: filePath, content, version: versionOf(updated), exists: true }
  })
}
