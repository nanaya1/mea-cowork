import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { hasUsableLegacyUserData } from '../legacyDataProbe'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('legacyDataProbe', () => {
  it.each(['missing', 'file', 'without-Data'])('rejects a legacy source that is %s', async (kind) => {
    const root = await mkdtemp(path.join(tmpdir(), 'legacy-probe-'))
    roots.push(root)
    const source = path.join(root, 'legacy')
    if (kind === 'file') await writeFile(source, 'not a directory')
    else if (kind === 'without-Data') await mkdir(source)
    expect(hasUsableLegacyUserData(source)).toBe(false)
  })

  it('accepts a readable real directory with Data', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'legacy-probe-'))
    roots.push(root)
    const source = path.join(root, 'legacy')
    await mkdir(path.join(source, 'Data'), { recursive: true })
    expect(hasUsableLegacyUserData(source)).toBe(true)
  })

  it('rejects a symlinked legacy root or Data directory', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'legacy-probe-'))
    roots.push(root)
    const source = path.join(root, 'legacy')
    const actual = path.join(root, 'actual')
    await mkdir(path.join(actual, 'Data'), { recursive: true })
    await symlink(actual, source, 'dir')
    expect(hasUsableLegacyUserData(source)).toBe(false)
  })
})
