import fs from 'node:fs'
import path from 'node:path'

/** Return true only for a readable real legacy userData root with a real Data directory. */
export function hasUsableLegacyUserData(legacyRoot: string): boolean {
  try {
    const root = fs.lstatSync(legacyRoot)
    const data = fs.lstatSync(path.join(legacyRoot, 'Data'))
    if (!root.isDirectory() || root.isSymbolicLink() || !data.isDirectory() || data.isSymbolicLink()) return false
    fs.accessSync(legacyRoot, fs.constants.R_OK | fs.constants.X_OK)
    fs.accessSync(path.join(legacyRoot, 'Data'), fs.constants.R_OK | fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}
