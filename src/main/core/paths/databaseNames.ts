export const DATABASE_FILENAME = 'meacowork.sqlite'
export const LEGACY_DATABASE_FILENAME = 'cherrystudio.sqlite'

export function isDatabaseFile(name: string, filename: string): boolean {
  return name === filename || name.startsWith(`${filename}-`)
}
