import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import { net } from 'electron'
import JSZip from 'jszip'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { agentGlobalSkillService } from '@data/services/AgentGlobalSkillService'

import { listSkillHub, withSkillHubPackages } from '../skillHub'
import type * as MockedModule from '../skillPaths'

vi.mock('../skillPaths', async (importOriginal) => ({
  ...(await importOriginal<typeof MockedModule>()),
  createTempDir: () => mkdtemp(path.join(tmpdir(), 'skillhub-test-'))
}))

const target = { id: 'target', version: '1.0.0' }

async function mockDownload(corruptDependency = false, version = target.version) {
  vi.stubEnv('MAIN_VITE_SKILLHUB_BASE_URL', 'https://skillhub.example')
  const outer = new JSZip()
  const skills: Array<typeof target & { path: string; sha256: string }> = []
  for (const id of ['target', 'dependency']) {
    const inner = new JSZip()
    inner.file('SKILL.md', `---\nname: ${id}\ndescription: Example skill\n---\n`)
    const bytes = await inner.generateAsync({ type: 'nodebuffer' })
    const entry = `skills/${id}/package.zip`
    outer.file(entry, bytes)
    skills.push({
      id,
      version: id === target.id ? version : target.version,
      path: entry,
      sha256:
        corruptDependency && id === 'dependency' ? '0'.repeat(64) : createHash('sha256').update(bytes).digest('hex')
    })
  }
  outer.file('manifest.json', JSON.stringify({ format: 'skillhub-offline-v1', skills }))
  const bytes = await outer.generateAsync({ type: 'uint8array' })
  vi.mocked(net.fetch).mockResolvedValueOnce(
    new Response(new Uint8Array(bytes), {
      headers: { 'content-type': 'application/zip' }
    })
  )
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.mocked(net.fetch).mockReset()
})

describe('SkillHub manual updates', () => {
  setupTestDatabase()
  it('updates in place, preserves disabled state and rejects a downgrade', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'skillhub-update-'))
    const spy = vi.spyOn(application, 'getPath').mockImplementation((key: string) => path.join(root, key))
    try {
      const { skillService } = await import('../SkillService')
      async function install(version: string) {
        vi.mocked(net.fetch).mockRejectedValueOnce(new Error('detail offline'))
        await mockDownload(false, version)
        return skillService.installSkillHub({ ...target, version })
      }
      await install(target.version)
      const local = agentGlobalSkillService.listAll().find((skill) => skill.sourceUrl === 'skillhub:target@1.0.0')!
      agentGlobalSkillService.updateGlobalEnabled(local.id, false)
      await install('1.1.0')
      await expect(install(target.version)).rejects.toThrow('different version')
      expect(agentGlobalSkillService.getById(local.id)).toMatchObject({
        folderName: local.folderName,
        isGlobalEnabled: false,
        sourceUrl: 'skillhub:target@1.1.0'
      })
      expect(agentGlobalSkillService.listAll()).toHaveLength(2)
    } finally {
      spy.mockRestore()
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('SkillHub catalog URLs', () => {
  it.each([
    { basePath: '', apiPrefix: '', iconPrefix: '' },
    { basePath: '/skillshub', apiPrefix: '/skillshub', iconPrefix: '' },
    { basePath: '/skillshub', apiPrefix: '/skillshub', iconPrefix: '/skillshub' },
    { basePath: '/skillshub/', apiPrefix: '/skillshub', iconPrefix: '/skillshub' }
  ])('resolves a published icon with base path "$basePath" and icon prefix "$iconPrefix"', async (fixture) => {
    const { basePath, apiPrefix, iconPrefix } = fixture
    const origin = 'https://skillhub.example'
    const iconPath = `/api/v1/public/skill-icons/${'a'.repeat(32)}`
    const iconUrl = iconPrefix + iconPath
    vi.stubEnv('MAIN_VITE_SKILLHUB_BASE_URL', origin + basePath)
    vi.mocked(net.fetch).mockImplementation(async (url) =>
      url === `${origin}${apiPrefix}/api/v1/public/market/skills?pageSize=48`
        ? Response.json({
            code: 200,
            data: {
              pages: 1,
              records: [{ ...target, name: 'Target', industry: '', domain: '', dependencies: [], iconUrl }]
            }
          })
        : new Response(null, { status: 404 })
    )

    const page = await listSkillHub({})
    expect(page?.records[0]?.iconUrl).toBe(origin + apiPrefix + iconPath)
  })
})

describe('SkillHub offline download', () => {
  it('stages dependencies ahead of the requested skill', async () => {
    await mockDownload()
    const result = await withSkillHubPackages(target, async (packages) =>
      Promise.all(
        packages.map(async (item) => [item.id, await readFile(path.join(item.directory, 'SKILL.md'), 'utf8')])
      )
    )
    expect(result).toEqual([
      ['dependency', expect.stringContaining('name: dependency')],
      ['target', expect.stringContaining('name: target')]
    ])
  })

  it('rejects a tampered dependency before making any member available to the installer', async () => {
    await mockDownload(true)
    const install = async () => {
      throw new Error('Unexpected write')
    }
    await expect(withSkillHubPackages(target, install)).rejects.toThrow('Package checksum mismatch: dependency')
  })
})
