export function isCoworkSkillSource(source: string | null | undefined): source is `cowork-resource:skill:${string}` {
  return source?.startsWith('cowork-resource:skill:') === true
}

/** Official Engineer Skills stay inside the application runtime as well. */
export function isOfficialEngineerSkillSource(
  source: string | null | undefined
): source is `cowork-engineer:skill:${string}` {
  return source?.startsWith('cowork-engineer:skill:') === true
}

/** 构造 Agent 的技能清单时，只有已安装的 Cowork 资源需要在线授权。 */
export async function filterUsablePersonalSkills<T extends { sourceUrl?: string | null }>(skills: T[]): Promise<T[]> {
  if (!skills.some(({ sourceUrl }) => isCoworkSkillSource(sourceUrl))) return skills
  try {
    const { listAuthorizedPersonalSkillKeys } = await import('@main/enterprise/personalResourceCatalog')
    const allowed = await listAuthorizedPersonalSkillKeys()
    return skills.filter(({ sourceUrl }) => !isCoworkSkillSource(sourceUrl) || allowed.has(sourceUrl))
  } catch {
    return skills.filter(({ sourceUrl }) => !isCoworkSkillSource(sourceUrl))
  }
}
