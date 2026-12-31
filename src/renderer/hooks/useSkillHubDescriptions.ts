import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cacheService } from '@data/CacheService'
import { usePersistCache } from '@data/hooks/useCache'
import { ipcApi } from '@renderer/ipc'
import type { InstalledSkill } from '@shared/types/skill'
import { skillHubSource } from '@shared/types/skillHub'

const key = 'skills.skillhub.descriptions'
const pending = new Set<string>()

export function rememberSkillHubDescription(item: { id: string; version: string; description?: string | null }) {
  const description = item.description?.trim()
  if (!description) return
  const source = skillHubSource(item.id, item.version)
  cacheService.setPersist(key, (previous) => ({ ...previous, [source]: description }))
}

// MEA:skillhub-catalog Keep market text out of SKILL.md and the agent's metadata.
async function backfill(source: string) {
  if (pending.has(source) || cacheService.getPersist(key)[source]) return
  const id = /^skillhub:([a-z0-9-]+)@/.exec(source)?.[1]
  if (!id) return
  pending.add(source)
  try {
    const item = await ipcApi.request('skill.skillhub.detail', { id })
    if (skillHubSource(item.id, item.version) === source) rememberSkillHubDescription(item)
  } catch {
    // Offline installs keep their package description until the next lookup.
  } finally {
    pending.delete(source)
  }
}

export function useSkillHubDescriptions<T extends InstalledSkill>(skills: T[]) {
  const { i18n } = useTranslation()
  const [descriptions] = usePersistCache(key)
  const chinese = (i18n.resolvedLanguage ?? i18n.language).toLowerCase().startsWith('zh')
  const sources = chinese
    ? skills
        .map((s) => s.sourceUrl)
        .filter((s) => s?.startsWith('skillhub:'))
        .join('\n')
    : ''
  useEffect(() => {
    if (!sources) return
    for (const source of sources.split('\n')) void backfill(source)
  }, [sources])
  return useMemo(() => {
    if (!sources) return skills
    return skills.map((skill) => {
      const description = skill.sourceUrl?.startsWith('skillhub:') && descriptions[skill.sourceUrl]
      return description ? { ...skill, description } : skill
    })
  }, [skills, descriptions, sources])
}
