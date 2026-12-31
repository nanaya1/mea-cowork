import path from 'node:path'

export const PORTABLE_KEY = 'meacowork-portable.exe'
export const APPIMAGE_KEY = 'meacowork.appimage'
const LEGACY_PORTABLE_KEY = 'cherry-studio-portable.exe'
const LEGACY_APPIMAGE_KEY = 'cherry-studio.appimage'

// A previous key is only an alias within the same installation directory.
export function legacyExecutableKey(executable: string): string | undefined {
  const name = path.basename(executable)
  const macSuffix = '/雪浪工匠.app/Contents/MacOS/雪浪工匠'
  if (executable.endsWith(macSuffix)) {
    return executable.slice(0, -macSuffix.length) + '/MEA Cowork.app/Contents/MacOS/MEA Cowork'
  }
  if (name === PORTABLE_KEY) return path.join(path.dirname(executable), LEGACY_PORTABLE_KEY)
  if (name === APPIMAGE_KEY) return path.join(path.dirname(executable), LEGACY_APPIMAGE_KEY)
  return undefined
}

export function isPortableExecutable(executable: string): boolean {
  const name = path.win32.basename(executable).toLowerCase()
  return name === PORTABLE_KEY || name === LEGACY_PORTABLE_KEY
}
