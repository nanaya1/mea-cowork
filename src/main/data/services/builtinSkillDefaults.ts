/** Built-in Skills that should remain disabled until the user enables them. */
const DEFAULT_DISABLED_BUILTIN_SKILLS: ReadonlySet<string> = new Set(['mechtool-mechanical-design'])

export function isBuiltinSkillDisabledByDefault(folderName: string): boolean {
  return DEFAULT_DISABLED_BUILTIN_SKILLS.has(folderName)
}
