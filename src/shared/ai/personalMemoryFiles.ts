import type { PersonalMemoryKind } from '@shared/data/preference/preferenceTypes'

export const PERSONAL_MEMORY_FILES = [
  { key: 'preference', fileName: 'PREFERENCE.md', title: 'Preference' },
  { key: 'method', fileName: 'METHOD.md', title: 'Method' },
  { key: 'term', fileName: 'TERM.md', title: 'Term' },
  { key: 'prohibition', fileName: 'PROHIBITION.md', title: 'Prohibition' }
] as const satisfies ReadonlyArray<{ key: PersonalMemoryKind; fileName: string; title: string }>

export type PersonalMemoryFileKey = (typeof PERSONAL_MEMORY_FILES)[number]['key']

export function personalMemoryFile(key: PersonalMemoryFileKey) {
  return PERSONAL_MEMORY_FILES.find((file) => file.key === key)!
}
