import { createHash, randomUUID } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, open, readdir, rm } from 'node:fs/promises'
import path from 'node:path'

// MEA:windows-attachment-copies Allow room for multi-digit image indices and longer extensions.
export function needsShortImagePath(temp: string, cwd: string): boolean {
  return temp.length + cwd.length + '/claude//00000000-0000-0000-0000-000000000000/images/1.png'.length >= 240
}

function hasExited(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

export async function sweepAttachmentCopies(root: string, exited = hasExited): Promise<void> {
  const owned =
    /^mea-att-([1-9]\d{0,9})-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.[a-zA-Z0-9]{1,12}$/
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const match = entry.isFile() && owned.exec(entry.name)
    if (match && exited(Number(match[1]))) await rm(path.join(root, entry.name), { force: true })
  }
}

async function digest(source: string | Buffer): Promise<string> {
  const hash = createHash('sha256')
  if (typeof source === 'string') {
    for await (const chunk of createReadStream(source)) hash.update(chunk)
  } else hash.update(source)
  return hash.digest('hex')
}

async function matchesOriginal(file: string, source: string | Buffer): Promise<boolean> {
  try {
    const stat = await lstat(file)
    if (!stat.isFile() || stat.nlink !== 1) return false
    return (await digest(file)) === (await digest(source))
  } catch {
    return false
  }
}

export class WindowsAttachmentCopies {
  private readonly bySource = new Map<string, string>()
  private initialized?: Promise<void>

  private readonly files = new Set<string>()
  private closed = false

  constructor(
    private readonly root: string,
    readonly includeImages = false
  ) {}

  private async initialize(): Promise<void> {
    await mkdir(this.root, { recursive: true })
    const info = await lstat(this.root)
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Invalid attachment temp root')
    await sweepAttachmentCopies(this.root).catch(() => undefined)
  }

  async create(source: string | Buffer, extension: string, managedRoot?: string): Promise<string> {
    if (this.closed) throw new Error('Attachment session closed')
    // Never change attributes on an existing attachment or publish a writable original.
    if (typeof source === 'string' && managedRoot && path.dirname(source) === managedRoot && source.length < 240) {
      const info = await lstat(source)
      if (
        info.isFile() &&
        info.nlink === 1 &&
        (info.mode & 0o222) === 0 &&
        !(await lstat(managedRoot)).isSymbolicLink()
      )
        return source
    }
    const ext = /^[.][a-z0-9]{1,12}$/i.test(extension) ? extension : '.bin'
    const key = typeof source === 'string' ? 'file:' + source : 'bytes:' + (await digest(source)) + ext
    const previous = this.bySource.get(key)
    if (previous && (await matchesOriginal(previous, source)) && !this.closed) return previous
    const target = path.join(this.root, 'mea-att-' + process.pid + '-' + randomUUID() + ext)
    if (target.length >= 260) throw new Error('Temporary attachment root too long')
    await (this.initialized ??= this.initialize())
    if (typeof source === 'string') await copyFile(source, target, constants.COPYFILE_EXCL)
    else {
      const file = await open(target, 'wx', 0o600)
      try {
        await file.writeFile(source).finally(() => file.close())
      } catch (error) {
        await rm(target, { force: true })
        throw error
      }
    }
    if (this.closed) {
      await rm(target, { force: true })
      throw new Error('Attachment session closed')
    }
    this.bySource.set(key, target)
    this.files.add(target)
    return target
  }

  async close(): Promise<void> {
    this.closed = true
    this.bySource.clear()
    await Promise.all([...this.files].map((file) => rm(file, { force: true })))
    this.files.clear()
  }
}
