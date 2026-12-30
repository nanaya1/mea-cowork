/** Built-in skills supplied by the app runtime rather than explicitly bound by a user. */
const RUNTIME_BUILTIN_SKILL_FOLDERS = new Set([
  'meacowork-browser',
  'meacowork-computer',
  'meacowork-tool-guide',
  'cherry-browser',
  'cherry-computer',
  'cherry-tool-guide'
])

export function isRuntimeBuiltinSkill(skill: { source: string; folderName: string }): boolean {
  return skill.source === 'builtin' && RUNTIME_BUILTIN_SKILL_FOLDERS.has(skill.folderName)
}
