import { randomUUID } from 'node:crypto'
import { copyFile, lstat, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { ProfileControlStore } from './ProfileControlStore'
import { type ProfileClaimJournalV1, ProfileClaimJournalV1Schema } from './ProfileSchemas'
import { copyTransferPlan, scanTransferTree, type TransferExcluded, type TransferFile } from './ProfileTreeTransfer'

export type ProfileClaimAllow = 'api-keys' | 'ordinary-config'
export type ProfileClaimCategory =
  | 'business-data'
  | 'ordinary-config'
  | 'api-key'
  | 'credentials'
  | 'session-cookies'
  | 'mcp-oauth'
  | 'copilot'
  | 'enterprise-resource'
  | 'sensitive'
  | 'runtime'
  | 'sqlite-unreadable'

export interface ProfileClaimPreviewItem {
  category: ProfileClaimCategory
  bytes: number
  paths: string[]
  credential: boolean
}

export type ProfileClaimPreview =
  | { status: 'already-claimed' }
  | { status: 'staged' }
  | { status: 'unsupported'; reason: 'target-not-empty' | 'target-not-writable'; detail?: string }
  | {
      status: 'ready'
      previewId: string
      totalBytes: number
      included: ProfileClaimPreviewItem[]
      excluded: ProfileClaimPreviewItem[]
      warnings?: string[]
    }

interface ProfileClaimServiceOptions {
  localUserData: string
  targetUserData: string
  journalPath?: string
  sqliteValidator?: (filePath: string) => Promise<void | string>
  rename?: (source: string, target: string) => Promise<void>
  confirmDurability?: ConstructorParameters<typeof ProfileControlStore<ProfileClaimJournalV1>>[2]
}

interface StoredPreview {
  previewId: string
  plan: Awaited<ReturnType<typeof scanTransferTree>>
  warnings: string[]
}

const NEVER_ALLOWED = new Set<ProfileClaimCategory>([
  'credentials',
  'session-cookies',
  'mcp-oauth',
  'copilot',
  'enterprise-resource',
  'sensitive',
  'runtime'
])

export class ProfileClaimService {
  private previewState: StoredPreview | undefined
  private readonly journal: ProfileControlStore<ProfileClaimJournalV1>

  constructor(private readonly options: ProfileClaimServiceOptions) {
    const journalPath =
      options.journalPath ??
      path.join(path.dirname(options.targetUserData), 'Runtime', 'ProfileClaim', 'claim-journal.json')
    this.journal = new ProfileControlStore(journalPath, ProfileClaimJournalV1Schema, options.confirmDurability)
  }

  async preview(): Promise<ProfileClaimPreview> {
    const writable = await this.canWriteTargetParent()
    if (!writable) {
      return {
        status: 'unsupported',
        reason: 'target-not-writable',
        detail: `Migration skipped because the target profile path is not writable: ${this.options.targetUserData}`
      }
    }
    const recovered = await this.recoverInterruptedCopy()
    if (recovered === 'committed') return { status: 'already-claimed' }
    if (recovered === 'staged') return { status: 'staged' }
    if (await this.isNonEmptyDirectory(this.options.targetUserData)) {
      return { status: 'unsupported', reason: 'target-not-empty' }
    }
    const previewId = randomUUID()
    const classify = (relativePath: string, directory: boolean) => {
      if (directory && this.requiresLeafClassification(relativePath)) {
        return { action: 'include', category: 'business-data' }
      }
      const category = this.category(relativePath)
      return NEVER_ALLOWED.has(category) || category === 'api-key' || category === 'ordinary-config'
        ? { action: 'exclude', category }
        : { action: 'include', category }
    }
    let plan = await scanTransferTree(this.options.localUserData, classify)
    let stable = false
    for (let attempt = 0; attempt < 3; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 150))
      const next = await scanTransferTree(this.options.localUserData, classify)
      if (this.sameTransferSnapshot(plan, next)) {
        stable = true
        break
      }
      plan = next
    }
    if (!stable) throw new Error('Legacy source data did not stabilize before migration')
    const warnings: string[] = plan.excluded
      .filter((item) => item.category === 'special-filesystem-entry')
      .map((item) => `${item.path}: special filesystem entry excluded`)
    const files = [...plan.files]
    const excluded = [...plan.excluded]
    if (this.options.sqliteValidator) {
      for (const file of [...files]) {
        if (/\.(?:sqlite|sqlite3|db)$/i.test(file.path)) {
          const filePath = path.join(this.options.localUserData, ...file.path.split('/'))
          try {
            const warning = await this.options.sqliteValidator(filePath)
            if (warning) warnings.push(`${file.path}: ${warning}`)
          } catch (error) {
            files.splice(files.indexOf(file), 1)
            excluded.push({
              path: file.path,
              category: 'sqlite-unreadable',
              size: (await stat(filePath)).size
            })
            warnings.push(`${file.path}: SQLite could not be opened and was excluded (${String(error)})`)
          }
        }
      }
    }
    const preparedPlan = { ...plan, files, excluded, totalBytes: files.reduce((total, file) => total + file.size, 0) }
    this.previewState = { previewId, plan: preparedPlan, warnings }
    return {
      status: 'ready',
      previewId,
      totalBytes: preparedPlan.totalBytes,
      included: this.summarizeFiles(preparedPlan.files),
      excluded: this.summarizeExcluded(preparedPlan.excluded),
      warnings
    }
  }

  async confirm(request: {
    previewId: string
    allow: ProfileClaimAllow[]
    signal?: AbortSignal
  }): Promise<{ status: 'claimed' } | { status: 'cancelled' }> {
    if (!this.previewState || this.previewState.previewId !== request.previewId) {
      throw new Error('Profile claim preview is missing or stale')
    }
    if (request.signal?.aborted) return { status: 'cancelled' }
    if (await this.isNonEmptyDirectory(this.options.targetUserData)) {
      throw new Error('Structured import is unsupported for a non-empty target')
    }

    const allowedCategories = new Set<ProfileClaimCategory>()
    if (request.allow.includes('api-keys')) allowedCategories.add('api-key')
    if (request.allow.includes('ordinary-config')) allowedCategories.add('ordinary-config')
    const extraFiles = this.previewState.plan.excluded
      .filter((item) => allowedCategories.has(item.category as ProfileClaimCategory))
      .map(async (item) => {
        const one = await scanTransferTree(this.options.localUserData, (relativePath, directory) => {
          const inside = relativePath === item.path || relativePath.startsWith(`${item.path}/`)
          if (!inside && directory && item.path.startsWith(`${relativePath}/`))
            return { action: 'include' as const, category: item.category }
          return inside
            ? { action: 'include' as const, category: item.category }
            : { action: 'exclude' as const, category: 'not-selected' }
        })
        return one.files
      })
    const files = [...this.previewState.plan.files, ...(await Promise.all(extraFiles)).flat()]
    const totalBytes = files.reduce((total, file) => total + file.size, 0)
    const operationId = randomUUID()
    const targetParent = path.dirname(this.options.targetUserData)
    const stagingRoot = path.join(targetParent, `.claim-${operationId}.staging`)
    await mkdir(targetParent, { recursive: true })
    await mkdir(path.dirname(this.journal.path), { recursive: true })
    await this.writeJournal({
      version: 1,
      phase: 'copying',
      operationId,
      previewId: request.previewId,
      sourceRoot: this.options.localUserData,
      targetRoot: this.options.targetUserData,
      stagingRoot
    })
    try {
      await mkdir(stagingRoot, { recursive: true })
      await copyTransferPlan(
        this.options.localUserData,
        stagingRoot,
        { files, excluded: [], totalBytes },
        async (source, target) => {
          if (request.signal?.aborted) throw Object.assign(new Error('Profile claim cancelled'), { code: 'ABORT_ERR' })
          await copyFile(source, target)
        }
      )
      if (request.signal?.aborted) {
        await rm(stagingRoot, { recursive: true, force: true })
        return { status: 'cancelled' }
      }
      // Windows cannot rename a directory over an existing empty directory.
      if (process.platform === 'win32' && !(await this.isNonEmptyDirectory(this.options.targetUserData))) {
        await rm(this.options.targetUserData, { recursive: true, force: true })
      }
      await (this.options.rename ?? rename)(stagingRoot, this.options.targetUserData)
      await this.writeJournal({
        version: 1,
        phase: 'staged',
        operationId,
        previewId: request.previewId,
        sourceRoot: this.options.localUserData,
        targetRoot: this.options.targetUserData,
        stagingRoot
      })
      this.previewState = undefined
      return { status: 'claimed' }
    } catch (error) {
      await rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined)
      if ((error as NodeJS.ErrnoException).code === 'ABORT_ERR') return { status: 'cancelled' }
      throw error
    }
  }

  private requiresLeafClassification(relativePath: string): boolean {
    return /^(?:Sensitive|Config)(?:\/|$)/i.test(relativePath)
  }

  private async writeJournal(value: ProfileClaimJournalV1): Promise<void> {
    const durability = await this.journal.write(value)
    if (durability.kind === 'committed-durability-unknown' && durability.reason !== 'unsupported') {
      throw new Error(`Profile claim journal durability is unknown: ${durability.error}`)
    }
  }

  private category(relativePath: string): ProfileClaimCategory {
    if (/^Credentials(?:\/|$)/i.test(relativePath)) return 'credentials'
    if (/^(?:Session|Cookies)(?:\/|$)/i.test(relativePath) || /(?:^|\/)Cookies(?:\/|$)/i.test(relativePath)) {
      return 'session-cookies'
    }
    if (/^Sensitive\/Mcp\/oauth(?:\/|$)/i.test(relativePath)) return 'mcp-oauth'
    if (/^Sensitive\/Copilot(?:\/|$)/i.test(relativePath)) return 'copilot'
    if (/^Sensitive(?:\/|$)/i.test(relativePath)) return 'sensitive'
    if (/^Data\/enterprise(?:\/|$)/i.test(relativePath)) return 'enterprise-resource'
    if (/^Data\/Agents\/\.claude(?:\/|$)/i.test(relativePath)) return 'runtime'
    if (/^(?:Runtime|temp|logs|crashDumps)(?:\/|$)/i.test(relativePath)) return 'runtime'
    if (/^(?:Config|Preferences)(?:\/|$)/i.test(relativePath)) {
      return /api[-_]?key|providers?\.json/i.test(relativePath) ? 'api-key' : 'ordinary-config'
    }
    return 'business-data'
  }

  private summarizeFiles(files: TransferFile[]): ProfileClaimPreviewItem[] {
    return this.summarize(
      files.map((file) => ({ path: file.path, size: file.size, category: this.category(file.path) }))
    )
  }

  private summarizeExcluded(items: TransferExcluded[]): ProfileClaimPreviewItem[] {
    return this.summarize(items)
  }

  private summarize(items: Array<{ path: string; size: number; category: string }>): ProfileClaimPreviewItem[] {
    const groups = new Map<ProfileClaimCategory, ProfileClaimPreviewItem>()
    for (const item of items) {
      const category = item.category as ProfileClaimCategory
      const group = groups.get(category) ?? { category, bytes: 0, paths: [], credential: this.isCredential(category) }
      group.bytes += item.size
      group.paths.push(item.path)
      groups.set(category, group)
    }
    return [...groups.values()]
  }

  private isCredential(category: ProfileClaimCategory): boolean {
    return ['credentials', 'session-cookies', 'mcp-oauth', 'copilot', 'api-key'].includes(category)
  }

  async commit(): Promise<void> {
    const state = await this.journal.read()
    if (state.kind !== 'ok') throw new Error('Profile claim is not staged')
    if (
      state.value.sourceRoot !== this.options.localUserData ||
      state.value.targetRoot !== this.options.targetUserData
    ) {
      throw new Error('Profile claim journal does not match source and target')
    }
    if (state.value.phase === 'committed') return
    if (state.value.phase !== 'staged') throw new Error('Profile claim is not staged')
    await this.writeJournal({ ...state.value, phase: 'committed', committedAt: new Date().toISOString() })
  }

  private async recoverInterruptedCopy(): Promise<'none' | 'staged' | 'committed'> {
    const state = await this.journal.read()
    if (state.kind === 'none') return 'none'
    if (state.kind === 'corrupt') throw new Error(`Profile claim journal is corrupt: ${state.error}`)
    if (state.value.sourceRoot !== this.options.localUserData) {
      throw new Error('Profile claim journal does not match source')
    }
    if (state.value.phase === 'committed') return 'committed'
    if (state.value.targetRoot !== this.options.targetUserData) {
      throw new Error('Profile claim journal does not match target')
    }
    if (state.value.phase === 'staged') return 'staged'
    await rm(state.value.stagingRoot, { recursive: true, force: true })
    if (await this.isNonEmptyDirectory(this.options.targetUserData)) {
      await this.writeJournal({ ...state.value, phase: 'staged' })
      return 'staged'
    }
    return 'none'
  }

  private async isNonEmptyDirectory(directory: string): Promise<boolean> {
    try {
      const stats = await lstat(directory)
      if (stats.isSymbolicLink()) throw new Error(`Refusing profile claim symbolic link: ${directory}`)
      if (!stats.isDirectory()) return true
      return this.hasBusinessData(directory, '')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  }

  private async canWriteTargetParent(): Promise<boolean> {
    let current = this.options.targetUserData
    while (true) {
      try {
        const stats = await lstat(current)
        if (stats.isSymbolicLink()) return false
        if (stats.isDirectory()) break
        return false
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return false
        const parent = path.dirname(current)
        if (parent === current) return false
        current = parent
      }
    }
    const probe = path.join(current, `.profile-claim-write-${randomUUID()}.tmp`)
    try {
      await writeFile(probe, '')
      await rm(probe, { force: true })
      return true
    } catch {
      await rm(probe, { force: true }).catch(() => undefined)
      return false
    }
  }

  private async hasBusinessData(directory: string, relativeDirectory: string): Promise<boolean> {
    const ignoredRuntimeRoots = new Set([
      'Cache',
      'Code Cache',
      'Crashpad',
      'DawnGraphiteCache',
      'DawnWebGPUCache',
      'GPUCache',
      'IndexedDB',
      'Local State',
      'Local Storage',
      'Network Persistent State',
      'Preferences',
      'Session Storage',
      'Service Worker',
      'Shared Dictionary',
      'SingletonCookie',
      'SingletonLock',
      'SingletonSocket',
      'TransportSecurity',
      'WebStorage',
      'defaultSessionData',
      'logs',
      'sessionData',
      'temp',
      'crashDumps',
      'users',
      'Partitions'
    ])
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const relative = relativeDirectory ? path.join(relativeDirectory, entry.name) : entry.name
      if (!relativeDirectory && ignoredRuntimeRoots.has(entry.name)) continue
      if (!relativeDirectory && entry.name === 'Data') return true
      if (entry.isSymbolicLink()) throw new Error(`Refusing profile claim symbolic link: ${path.join(directory, entry.name)}`)
      if (entry.isDirectory()) {
        if (await this.hasBusinessData(path.join(directory, entry.name), relative)) return true
      } else if (entry.isFile()) {
        if (!relativeDirectory && /^(?:\.updaterId|window-state\.json)$/i.test(entry.name)) continue
        return true
      } else {
        return true
      }
    }
    return false
  }

  private sameTransferSnapshot(
    left: Awaited<ReturnType<typeof scanTransferTree>>,
    right: Awaited<ReturnType<typeof scanTransferTree>>
  ): boolean {
    if (left.files.length !== right.files.length || left.excluded.length !== right.excluded.length) return false
    const filesEqual = left.files.every((file, index) => {
      const other = right.files[index]
      return file.path === other.path && file.size === other.size && file.sha256 === other.sha256
    })
    if (!filesEqual) return false
    return left.excluded.every((item, index) => {
      const other = right.excluded[index]
      return item.path === other.path && item.category === other.category && item.size === other.size
    })
  }
}
