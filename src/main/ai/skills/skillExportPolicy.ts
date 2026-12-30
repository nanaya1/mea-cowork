import type { InstalledSkill } from '@shared/data/api/schemas/skills'

import { isCoworkSkillSource, isOfficialEngineerSkillSource } from './coworkSkillAccess'
import { normalizeFolderKey } from './skillPaths'

/** Bundled skills whose tools only exist inside MEA Cowork; never project them to ~/.agents/skills. */
export const RUNTIME_ONLY_BUILTIN_SKILLS = ['meacowork-browser', 'meacowork-computer', 'meacowork-tool-guide'] as const

const RUNTIME_ONLY = new Set<string>([
  ...RUNTIME_ONLY_BUILTIN_SKILLS,
  'cherry-browser',
  'cherry-computer',
  'cherry-tool-guide'
])

export function isSkillExternallyExportable(
  skill: Pick<InstalledSkill, 'source' | 'folderName'> & Partial<Pick<InstalledSkill, 'sourceUrl'>>
): boolean {
  // Cowork 技能需要在应用内复核资源权限，不能投影到外部运行时。
  if (isCoworkSkillSource(skill.sourceUrl) || isOfficialEngineerSkillSource(skill.sourceUrl)) return false
  if (skill.source !== 'builtin') return true
  return !RUNTIME_ONLY.has(normalizeFolderKey(skill.folderName))
}
