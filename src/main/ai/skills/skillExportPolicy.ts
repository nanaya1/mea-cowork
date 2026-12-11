import type { InstalledSkill } from '@shared/data/api/schemas/skills'

import { isCoworkSkillSource } from './coworkSkillAccess'
import { normalizeFolderKey } from './skillPaths'

/** Bundled skills whose tools only exist inside Cherry; never project them to ~/.agents/skills. */
export const CHERRY_RUNTIME_ONLY_BUILTIN_SKILLS = ['cherry-browser', 'cherry-computer', 'cherry-tool-guide'] as const

const CHERRY_RUNTIME_ONLY = new Set<string>(CHERRY_RUNTIME_ONLY_BUILTIN_SKILLS)

export function isSkillExternallyExportable(
  skill: Pick<InstalledSkill, 'source' | 'folderName'> & Partial<Pick<InstalledSkill, 'sourceUrl'>>
): boolean {
  // Cowork 技能需要在应用内复核资源权限，不能投影到外部运行时。
  if (isCoworkSkillSource(skill.sourceUrl)) return false
  if (skill.source !== 'builtin') return true
  return !CHERRY_RUNTIME_ONLY.has(normalizeFolderKey(skill.folderName))
}
