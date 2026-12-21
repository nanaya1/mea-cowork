import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { expect, it } from 'vitest'

import { needsShortImagePath, sweepAttachmentCopies, WindowsAttachmentCopies } from '../windowsAttachmentCopies'

it('detects the reported Windows cache layout without changing short workspaces', () => {
  const temp = 'C:/Users/exampleuser/AppData/Local/Temp'
  expect(needsShortImagePath(temp, 'a'.repeat(195))).toBe(true)
  expect(needsShortImagePath(temp, 'C:/work')).toBe(false)
})

it('preserves bytes and isolates concurrent copies, failures and cleanup', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mea-test-'))
  try {
    const src = path.join(root, 'original.png')
    const bytes = Buffer.from([0, 255, 128, 13, 10])
    await writeFile(src, bytes)
    const a = new WindowsAttachmentCopies(root)
    const b = new WindowsAttachmentCopies(root)
    const first = await a.create(src, '.png')
    const second = await b.create(bytes, '.png')
    expect(first).not.toBe(second)
    expect(await b.create(Buffer.from(bytes), '.png')).toBe(second)
    expect(await a.create(bytes, '.png')).not.toBe(second)
    expect(await readFile(first)).toEqual(bytes)
    await expect(a.create(src + '.missing', '.png')).rejects.toThrow()
    await a.close()
    await expect(readFile(first)).rejects.toThrow()
    expect(await readFile(second)).toEqual(bytes)
    expect(await readFile(src)).toEqual(bytes)
    await b.close()
    await expect(a.create(bytes, '.png')).rejects.toThrow()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('reuses only a short read-only managed file without ever cleaning up the original', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mea-managed-'))
  const src = path.join(root, 'original.png')
  const copies = new WindowsAttachmentCopies(root, true)
  try {
    await writeFile(src, 'original')
    const first = await copies.create(src, '.png', root)
    expect(first).not.toBe(src)
    expect(await copies.create(src, '.png', root)).toBe(first)
    await writeFile(first, 'modified')
    const second = await copies.create(src, '.png', root)
    expect(second).not.toBe(first)
    expect(await readFile(second, 'utf8')).toBe('original')
    await writeFile(src, 'updated')
    const updated = await copies.create(src, '.png', root)
    expect(updated).not.toBe(second)
    expect(await readFile(updated, 'utf8')).toBe('updated')
    await chmod(src, 0o444)
    expect(await copies.create(src, '.png', root)).toBe(src)
    expect(await copies.create(src, '.png', path.join(root, 'another-account'))).not.toBe(src)
    await copies.close()
    expect(await readFile(src, 'utf8')).toBe('updated')
  } finally {
    await chmod(src, 0o600)
    await rm(root, { recursive: true, force: true })
  }
})

it('keeps other accounts and active processes out of orphan cleanup', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mea-account-'))
  const other = await mkdtemp(path.join(tmpdir(), 'mea-other-'))
  try {
    const name = 'mea-att-12345-00000000-0000-4000-8000-000000000000.png'
    const live = path.join(root, name.replace('12345', String(process.pid)))
    const unrelated = path.join(root, 'original.png')
    const stale = path.join(root, name)
    const foreign = path.join(other, name)
    for (const file of [live, unrelated, stale, foreign]) await writeFile(file, 'data')
    await sweepAttachmentCopies(root, (pid) => pid === 12345)
    await expect(readFile(stale)).rejects.toMatchObject({ code: 'ENOENT' })
    for (const file of [live, unrelated, foreign]) expect(await readFile(file, 'utf8')).toBe('data')
  } finally {
    for (const dir of [root, other]) await rm(dir, { recursive: true, force: true })
  }
})

it('keeps a long read-only managed original intact when the connection closes', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mea-long-'))
  const src = path.join(root, 'x'.repeat(240 - root.length - 5) + '.png')
  const copies = new WindowsAttachmentCopies(root, true)
  try {
    await writeFile(src, 'immutable')
    await chmod(src, 0o444)
    const short = await copies.create(src, '.png', root)
    expect(short.length).toBeLessThan(src.length)
    expect(await readFile(short, 'utf8')).toBe('immutable')
    await copies.close()
    await expect(readFile(short)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(src, 'utf8')).toBe('immutable')
  } finally {
    await chmod(src, 0o600)
    await rm(root, { recursive: true, force: true })
  }
})
