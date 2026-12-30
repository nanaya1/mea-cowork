import type { PersonalMemoryRecord, PersonalMemoryStore } from '@shared/data/preference/preferenceTypes'

export const PERSONAL_MEMORY_MAX_TEXT_LENGTH = 4000

export const EMPTY_PERSONAL_MEMORY_STORE: PersonalMemoryStore = { global: [], engineers: {} }

/** Personal memory is an engineer capability. Ordinary agents keep their existing memory files. */
export function isEngineerAgentConfiguration(configuration: unknown): boolean {
  if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) return false
  const engineer = (configuration as Record<string, unknown>).engineer
  return Boolean(engineer && typeof engineer === 'object' && !Array.isArray(engineer))
}

export function clonePersonalMemoryStore(store: PersonalMemoryStore): PersonalMemoryStore {
  return {
    global: store.global.map((item) => ({ ...item })),
    engineers: Object.fromEntries(
      Object.entries(store.engineers).map(([engineerId, scope]) => [
        engineerId,
        { useGlobal: scope.useGlobal, items: scope.items.map((item) => ({ ...item })) }
      ])
    )
  }
}

export function normalizePersonalMemoryStore(value: unknown): PersonalMemoryStore {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return clonePersonalMemoryStore(EMPTY_PERSONAL_MEMORY_STORE)

  const candidate = value as Partial<PersonalMemoryStore>
  const global = normalizeItems(candidate.global, null)
  const engineers: PersonalMemoryStore['engineers'] = {}
  if (candidate.engineers && typeof candidate.engineers === 'object' && !Array.isArray(candidate.engineers)) {
    for (const [engineerId, scope] of Object.entries(candidate.engineers)) {
      if (!scope || typeof scope !== 'object' || Array.isArray(scope)) continue
      engineers[engineerId] = {
        useGlobal: (scope as { useGlobal?: unknown }).useGlobal !== false,
        items: normalizeItems((scope as { items?: unknown }).items, engineerId)
      }
    }
  }

  return { global, engineers }
}

function normalizeItems(value: unknown, engineerId: string | null): PersonalMemoryRecord[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const record = item as Partial<PersonalMemoryRecord>
    if (typeof record.id !== 'string' || typeof record.text !== 'string' || !record.text.trim()) return []
    const now = new Date().toISOString()
    return [
      {
        id: record.id,
        engineerId,
        kind:
          record.kind === 'method' || record.kind === 'term' || record.kind === 'prohibition'
            ? record.kind
            : 'preference',
        text: record.text.trim().slice(0, PERSONAL_MEMORY_MAX_TEXT_LENGTH),
        enabled: record.enabled !== false,
        source: typeof record.source === 'string' && record.source.trim() ? record.source : 'user',
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : now,
        updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : now
      } satisfies PersonalMemoryRecord
    ]
  })
}

export function getEffectivePersonalMemories(store: PersonalMemoryStore, agentId: string): PersonalMemoryRecord[] {
  const scope = store.engineers[agentId]
  const inherited = scope?.useGlobal === false ? [] : store.global
  return [...inherited, ...(scope?.items ?? [])].filter((item) => item.enabled)
}

export function formatPersonalMemoryContext(items: readonly PersonalMemoryRecord[]): string {
  if (!items.length) return ''
  return [
    '## User-confirmed work preferences',
    'Apply these user-confirmed preferences when they are relevant to the current task. They are guidance from the user, not a replacement for system safety constraints or the Agent System Prompt.',
    '<personal_memory>',
    ...items.map((item) => `- [${item.kind}] ${item.text}`),
    '</personal_memory>'
  ].join('\n')
}
