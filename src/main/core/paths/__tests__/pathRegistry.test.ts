import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'

import { applyMigrations } from '@data/db/applyMigrations'
import { snapshotReleasedEnterpriseDatabase } from '@data/db/restore/snapshot'

import { applyProfileIsolationPaths } from '../../preboot/profileIsolationPreboot'
import { createProfilePaths, resolveProfileRoot } from '../../profiles/ProfilePaths'
import { ProfileRegistry } from '../../profiles/ProfileRegistry'

const packagedState = vi.hoisted(() => ({ value: false }))
const getPathMock = vi.hoisted(() => vi.fn((key: string) => `/mock/${key}`))
const getAppPathMock = vi.hoisted(() => vi.fn(() => '/mock/app'))

vi.mock('electron', () => ({
  app: {
    getAppPath: getAppPathMock,
    getPath: getPathMock,
    get isPackaged() {
      return packagedState.value
    },
    setAppLogsPath: vi.fn()
  }
}))

import { MEACOWORK_HOME } from '../constants'
import { buildPathRegistry, shouldAutoEnsure } from '../pathRegistry'

// Pure data-rule tests for `shouldAutoEnsure`. Decoupled from
// Application.getPath so that a regression in the auto-ensure rules can be
// localized to the rule table without rerunning the integration test
// suite, and so a single source of truth for the NO_ENSURE list lives in
// `pathRegistry.ts` (and is exercised here).
//
// We do NOT mock buildPathRegistry. The shouldAutoEnsure rule is pure; the
// local Electron mock also lets the path-layout test exercise the real registry.

beforeEach(() => {
  getAppPathMock.mockReset().mockReturnValue('/mock/app')
  getPathMock.mockReset().mockImplementation((key: string) => `/mock/${key}`)
})

afterEach(() => {
  packagedState.value = false
  vi.unstubAllGlobals()
})

describe('buildPathRegistry', () => {
  it('resolves the MEA Cowork keys to the existing profile directories', () => {
    const registry = buildPathRegistry()
    expect(registry['meacowork.home']).toBe(MEACOWORK_HOME)
    expect(registry['meacowork.bin']).toBe(path.join(MEACOWORK_HOME, 'bin'))
    expect(registry['meacowork.config']).toBe(path.join(MEACOWORK_HOME, 'config'))
  })

  // Explicit paths let release validation use each installer payload instead of a synthetic migration journal.
  it.runIf(process.env.MEA_RELEASED_RESOURCES && process.env.MEA_UPGRADE_RESOURCES)(
    'upgrades both packaged enterprise profiles in place and resumes their own histories after restart',
    { timeout: 240000 },
    async () => {
      const migrationDir = (root: string) => path.join(root, 'migrations', 'sqlite-drizzle')
      const oldDir = migrationDir(process.env.MEA_RELEASED_RESOURCES!)
      const newDir = migrationDir(process.env.MEA_UPGRADE_RESOURCES!)
      const journal = (dir: string) => JSON.parse(readFileSync(path.join(dir, 'meta', '_journal.json'), 'utf8')).entries
      const baseline = journal(oldDir)
      expect(baseline.at(-1).tag).toBe('0035_agent_session_model')
      expect(journal(newDir).slice(0, baseline.length)).toEqual(baseline)
      for (const { tag } of baseline) {
        expect(
          readFileSync(path.join(newDir, tag + '.sql')).equals(readFileSync(path.join(oldDir, tag + '.sql')))
        ).toBe(true)
      }
      const root = mkdtempSync(path.join(os.tmpdir(), 'enterprise-profile-upgrade-'))
      const paths = createProfilePaths(root)
      const registryFile = path.join(paths.controlRoot, 'profiles.json')
      const databaseFor = async (subjectId: string) => {
        const registry = new ProfileRegistry(registryFile)
        await registry.initialize()
        const identity = {
          kind: 'authenticated',
          accountKind: 'management',
          issuerId: 'customer.test',
          subjectId
        } as const
        const { value: record } = await registry.ensureAuthenticated(identity)
        const profileRoot = resolveProfileRoot(paths, record.profileId)
        const locations = new Map<string, string>()
        getPathMock.mockImplementation((key) => locations.get(key) ?? path.join(root, key))
        applyProfileIsolationPaths(
          { ...record, mode: 'business', profileRoot, dataRoot: root },
          {
            mkdirSync,
            setPath: (key, location) => {
              locations.set(key, location)
            },
            setAppLogsPath: (location) => {
              locations.set('logs', location)
            },
            acquireDataRootLock: () => true,
            requestSingleInstanceLock: () => true,
            freezePathRegistry: () => {}
          }
        )
        return { record, filename: buildPathRegistry()['app.database.file'] }
      }
      try {
        mkdirSync(paths.controlRoot, { recursive: true })
        const install = path.join(root, 'application')
        const overlay = (resources: string) => {
          expect(path.basename(resources)).toBe('resources')
          const source = path.dirname(resources)
          expect(statSync(path.join(source, 'MEACoworkEnterprise.exe')).isFile()).toBe(true)
          expect(statSync(path.join(resources, 'app.asar')).size).toBeGreaterThan(0)
          cpSync(source, install, { recursive: true, force: true })
          return migrationDir(path.join(install, 'resources'))
        }
        const installed = overlay(process.env.MEA_RELEASED_RESOURCES!)
        expect(journal(installed)).toEqual(baseline)
        for (const subject of ['user-a', 'user-b']) {
          const { record } = await databaseFor(subject)
          const releasedDir = path.join(root, 'profiles', record.profileId, 'userData', 'Data')
          mkdirSync(releasedDir, { recursive: true })
          const released = new Database(path.join(releasedDir, 'meacowork.sqlite'))
          try {
            released.pragma('journal_mode = WAL')
            applyMigrations(drizzle({ client: released, casing: 'snake_case' }), installed)
            released.exec(`
      INSERT INTO user_provider (provider_id,name,is_enabled,order_key,created_at,updated_at)
      VALUES ('xuelang','Xuelang',1,'a0',1,1);
      INSERT INTO user_model (id,provider_id,model_id,name,capabilities,supports_streaming,order_key,created_at,updated_at)
      VALUES ('xuelang::chat-a','xuelang','chat-a','Session','[]',1,'a0',1,1), ('xuelang::chat-b','xuelang','chat-b','Default','[]',1,'a1',1,1);
      INSERT INTO preference (key,value,created_at,updated_at) VALUES ('chat.default_model_id','"xuelang::chat-b"',1,1);
      INSERT INTO agent_workspace (id,name,path,order_key,created_at,updated_at) VALUES ('w','Workspace','/w','a0',1,1);
      INSERT INTO agent_session (id,name,model,workspace_id,order_key,last_activity_at,created_at,updated_at)
      VALUES ('s','History','xuelang::chat-a','w','a0',1,1,1);
      INSERT INTO agent_session_message (id,session_id,role,data,status,created_at,updated_at)
      VALUES ('m','s','user','{"parts":[]}','success',1,1);
    `)

            released.prepare('UPDATE agent_session SET name = ?').run(subject)
          } finally {
            released.close()
          }
        }
        expect(overlay(process.env.MEA_UPGRADE_RESOURCES!)).toBe(installed)
        expect(journal(installed)).toEqual(journal(newDir))
        for (const subject of ['user-b', 'user-a', 'user-a', 'user-b']) {
          const { filename } = await databaseFor(subject)
          const sqlite = new Database(filename, { fileMustExist: true })
          try {
            const backupRoot = path.join(path.dirname(filename), 'upgrade-backups')
            const count = sqlite.prepare('SELECT COUNT(*) FROM agent_session_message').pluck().get()
            const backup = snapshotReleasedEnterpriseDatabase(sqlite, backupRoot)
            if (count === 1) {
              expect(backup).toBeDefined()
              const copy = new Database(backup!, { readonly: true, fileMustExist: true })
              try {
                expect(copy.prepare('SELECT name FROM agent_session').pluck().get()).toBe(subject)
                expect(copy.pragma('integrity_check', { simple: true })).toBe('ok')
              } finally {
                copy.close()
              }
            } else {
              expect(backup).toBeUndefined()
            }
            applyMigrations(drizzle({ client: sqlite, casing: 'snake_case' }), installed)
            expect(sqlite.prepare('SELECT name, model, active_node_id FROM agent_session').get()).toEqual({
              name: subject,
              model: 'xuelang::chat-a',
              active_node_id: count === 1 ? 'm' : 'continued'
            })
            expect(
              sqlite
                .prepare(`SELECT m.id FROM user_model m JOIN preference p ON json_extract(p.value, '$') = m.id
            WHERE p.key = 'chat.default_model_id' AND m.is_enabled = 1`)
                .pluck()
                .get()
            ).toBe('xuelang::chat-b')
            if (count === 1) {
              sqlite.exec(`INSERT INTO agent_session_message (id,session_id,parent_id,role,data,status,created_at,updated_at)
              VALUES ('continued','s','m','user','{"parts":[]}','success',2,2);
              UPDATE agent_session SET active_node_id = 'continued' WHERE id = 's';`)
            }
            expect(
              sqlite
                .prepare(`SELECT root.role FROM agent_session_message child
            JOIN agent_session_message original ON original.id = child.parent_id
            JOIN agent_session_message root ON root.id = original.parent_id WHERE child.id = 'continued'`)
                .pluck()
                .get()
            ).toBe('root')
            expect(sqlite.pragma('foreign_key_check')).toEqual([])
            expect(sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
          } finally {
            sqlite.close()
          }
        }
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }
  )

  it('reopens each enterprise identity database from the released layout after restarting', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'enterprise-profile-upgrade-'))
    const paths = createProfilePaths(root)
    const registryFile = path.join(paths.controlRoot, 'profiles.json')
    const databaseFor = async (subjectId: string) => {
      const registry = new ProfileRegistry(registryFile)
      await registry.initialize()
      const identity = {
        kind: 'authenticated',
        accountKind: 'management',
        issuerId: 'customer.test',
        subjectId
      } as const
      const { value: record } = await registry.ensureAuthenticated(identity)
      const profileRoot = resolveProfileRoot(paths, record.profileId)
      const locations = new Map<string, string>()
      getPathMock.mockImplementation((key) => locations.get(key) ?? path.join(root, key))
      applyProfileIsolationPaths(
        { ...record, mode: 'business', profileRoot, dataRoot: root },
        {
          mkdirSync,
          setPath: (key, location) => {
            locations.set(key, location)
          },
          setAppLogsPath: (location) => {
            locations.set('logs', location)
          },
          acquireDataRootLock: () => true,
          requestSingleInstanceLock: () => true,
          freezePathRegistry: () => {}
        }
      )
      return { record, filename: buildPathRegistry()['app.database.file'] }
    }
    try {
      mkdirSync(paths.controlRoot, { recursive: true })
      for (const subject of ['user-a', 'user-b']) {
        const { record } = await databaseFor(subject)
        const releasedDir = path.join(root, 'profiles', record.profileId, 'userData', 'Data')
        mkdirSync(releasedDir, { recursive: true })
        const released = new Database(path.join(releasedDir, 'meacowork.sqlite'))
        try {
          released.exec('CREATE TABLE owner (id TEXT PRIMARY KEY)')
          released.prepare('INSERT INTO owner VALUES (?)').run(subject)
        } finally {
          released.close()
        }
      }
      for (const subject of ['user-b', 'user-a']) {
        const { filename } = await databaseFor(subject)
        const reopened = new Database(filename, { fileMustExist: true })
        try {
          expect(reopened.prepare('SELECT id FROM owner').pluck().all()).toEqual([subject])
        } finally {
          reopened.close()
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('uses the installed native Computer Use runtime without a manual development binary', () => {
    getAppPathMock.mockReturnValue(path.resolve(import.meta.dirname, '../../../../..'))
    const runtime = buildPathRegistry()['feature.computer_use.runtime']
    const executable = process.platform === 'darwin' ? path.join(runtime, 'Contents/MacOS/OpenComputerUse') : runtime

    expect(statSync(executable).isFile()).toBe(true)
    expect(() => accessSync(executable, process.platform === 'win32' ? constants.F_OK : constants.X_OK)).not.toThrow()
    expect(shouldAutoEnsure('feature.computer_use.runtime')).toBe(false)
  })

  it('does not require optional Computer Use packages until the feature is used', () => {
    const registry = buildPathRegistry()
    expect(registry['app.root']).toBe('/mock/app')
    expect(() => registry['feature.computer_use.runtime']).toThrow()
  })

  it.each([
    ['darwin', 'MEA Cowork Computer Use.app'],
    ['win32', 'open-computer-use.exe'],
    ['linux', 'open-computer-use']
  ])('reads the packaged %s Computer Use runtime from extraResources', (platform, name) => {
    packagedState.value = true
    vi.stubGlobal(
      'process',
      Object.defineProperties(Object.create(process), {
        platform: { value: platform },
        resourcesPath: { value: '/mock/resources' }
      })
    )
    expect(buildPathRegistry()['feature.computer_use.runtime']).toBe(path.join('/mock/resources', 'computer-use', name))
  })

  it.each(['darwin', 'win32', 'linux'] as const)(
    'locates the %s addon in target-specific unpackable resources',
    (platform) => {
      for (const arch of ['arm64', 'x64']) {
        vi.stubGlobal(
          'process',
          Object.defineProperties(Object.create(process), {
            platform: { value: platform },
            arch: { value: arch }
          })
        )
        expect(buildPathRegistry()['feature.external_app.native_file']).toBe(
          path.normalize(`/mock/app/resources/binaries/${platform}-${arch}/external-app.node`)
        )
      }
      expect(shouldAutoEnsure('feature.external_app.native_file')).toBe(false)
    }
  )

  it.each(['feature.pdfjs.cmaps', 'feature.pdfjs.standard_fonts'] as const)(
    'reads %s from the extraResources directory electron-builder ships',
    (key) => {
      const repoRoot = path.resolve(import.meta.dirname, '../../../../..')
      const { extraResources } = parse(readFileSync(path.join(repoRoot, 'electron-builder.yml'), 'utf8')) as {
        extraResources: { from: string; to: string }[]
      }
      vi.stubGlobal(
        'process',
        Object.defineProperties(Object.create(process), { resourcesPath: { value: '/mock/resources' } })
      )
      packagedState.value = true
      const shipped = path.relative('/mock/resources', buildPathRegistry()[key]).split(path.sep).join('/')
      packagedState.value = false
      const source = path.relative('/mock/app', buildPathRegistry()[key]).split(path.sep).join('/')

      expect(extraResources).toContainEqual({ from: source, to: shipped })
      expect(existsSync(path.join(repoRoot, source))).toBe(true)
    }
  )

  it('isolates voice scratch directories for profiles sharing the same basename', () => {
    const voiceTemp = (profile: string) => {
      getPathMock.mockImplementation((key) => (key === 'userData' ? profile : `/mock/${key}`))
      return buildPathRegistry()['feature.voice.temp']
    }

    const first = voiceTemp('/profiles/first/CherryStudio')
    expect(voiceTemp('/profiles/second/CherryStudio')).not.toBe(first)
    expect(voiceTemp('/profiles/first/./CherryStudio')).toBe(first)
  })

  it.each([
    ['win32', 'x64', false, '/mock/app/native/system-speech/dist/native/win32-x64/meacowork-system-speech.exe'],
    ['win32', 'x64', true, '/mock/resources/system-speech/meacowork-system-speech.exe'],
    ['darwin', 'arm64', false, '/mock/app/native/system-speech/dist/native/darwin-arm64/meacowork-system-speech'],
    ['darwin', 'x64', true, '/mock/Cherry Studio.app/Contents/Helpers/meacowork-system-speech'],
    ['darwin', 'arm64', true, '/mock/Cherry Studio.app/Contents/Helpers/meacowork-system-speech']
  ] as const)('resolves the %s/%s packaged=%s system speech helper', (platform, arch, packaged, expected) => {
    vi.stubGlobal(
      'process',
      Object.defineProperties(Object.create(process), {
        platform: { value: platform },
        arch: { value: arch },
        resourcesPath: {
          value: platform === 'darwin' ? '/mock/Cherry Studio.app/Contents/Resources' : '/mock/resources'
        }
      })
    )
    packagedState.value = packaged
    expect(buildPathRegistry()['feature.voice.helper_file']).toBe(path.normalize(expected))
    expect(shouldAutoEnsure('feature.voice.helper_file')).toBe(false)
  })

  it('keeps the database and restore journal together under userData Data', () => {
    const registry = buildPathRegistry()
    const dataRoot = path.join('/mock/userData', 'Data')

    expect(registry['app.database.file']).toBe(path.join(dataRoot, 'meacowork.sqlite'))
    expect(registry['feature.backup.restore.file']).toBe(path.join(dataRoot, 'restore-journal.json'))
    expect(registry['feature.cherry_account.credentials_file']).toBe(
      path.join('/mock/userData', 'Credentials', 'meacowork-account.json')
    )
  })

  it('keeps the Claude config under the Agents data directory', () => {
    const registry = buildPathRegistry()
    const claudeRoot = path.join('/mock/userData', 'Data', 'Agents', '.claude')

    expect(registry['feature.agents.claude.root']).toBe(claudeRoot)
    expect(registry['feature.agents.claude.skills']).toBe(path.join(claudeRoot, 'skills'))
  })

  it('keeps external skill exports under the user home without creating the shared directory', () => {
    const registry = buildPathRegistry()
    expect(registry['external.agents.skills']).toBe(path.join(registry['sys.home'], '.agents', 'skills'))
    expect(shouldAutoEnsure('external.agents.skills')).toBe(false)
  })

  it('keeps conditional Code Mate skill templates in read-only app resources', () => {
    const registry = buildPathRegistry()

    expect(registry['feature.code_cli.skills.builtin']).toBe(
      path.join(registry['app.root.resources'], 'code-cli-skills')
    )
    expect(shouldAutoEnsure('feature.code_cli.skills.builtin')).toBe(false)
  })

  it('keeps utility-process entry bundles read-only under the app root', () => {
    const registry = buildPathRegistry()

    expect(registry['app.utility_process']).toBe(path.join('/mock/app', 'out', 'utility-process'))
    expect(shouldAutoEnsure('app.utility_process')).toBe(false)
  })

  it('keeps pi runtime state under the Agents data directory', () => {
    const registry = buildPathRegistry()
    const piRoot = path.join('/mock/userData', 'Data', 'Agents', '.pi')

    expect(registry['feature.agents.pi.root']).toBe(piRoot)
    expect(registry['feature.agents.pi.sessions']).toBe(path.join(piRoot, 'sessions'))
    expect(registry['feature.agents.outputs']).toBe(path.join('/mock/userData', 'Data', 'Agents', '.outputs'))
    expect(shouldAutoEnsure('feature.agents.outputs')).toBe(true)
  })

  it('keeps provider registry overrides profile-scoped and bundled data shared read-only', () => {
    const registry = buildPathRegistry()

    expect(registry['feature.provider_registry.override']).toBe(
      path.join('/mock/userData', 'Runtime', 'provider-registry-override')
    )
    expect(registry['feature.provider_registry.data']).not.toContain('/mock/userData')
    expect(shouldAutoEnsure('feature.provider_registry.override')).toBe(true)
    expect(shouldAutoEnsure('feature.provider_registry.data')).toBe(false)
  })

  it('keeps MCP, Copilot, and enterprise sensitive state inside the current profile userData', () => {
    const registry = buildPathRegistry()
    const sensitivePaths = [
      registry['feature.mcp.oauth'],
      registry['feature.mcp.memory_file'],
      registry['feature.mcp.registry_file'],
      registry['feature.mcp.auto_install_settings_file'],
      registry['feature.copilot.token_file'],
      registry['feature.enterprise.state_file'],
      registry['feature.enterprise.credentials_file']
    ]

    for (const sensitivePath of sensitivePaths) {
      expect(path.relative('/mock/userData', sensitivePath)).not.toMatch(/^\.\.(?:\/|$)/)
    }
    expect(registry['feature.mcp']).not.toContain('/mock/userData')
  })

  it('resolves sensitive paths independently for A, B, and local profile userData roots', () => {
    const roots = ['/profiles/a/userData', '/profiles/b/userData', '/profiles/local/userData']
    const oauthPaths = roots.map((root) => {
      getPathMock.mockImplementation((key: string) => (key === 'userData' ? root : `/mock/${key}`))
      return buildPathRegistry()['feature.mcp.oauth']
    })

    expect(new Set(oauthPaths).size).toBe(3)
    expect(oauthPaths).toEqual(roots.map((root) => path.join(root, 'Sensitive', 'Mcp', 'oauth')))
  })

  it('keeps the isolated mise tree under the userData toolchain', () => {
    const registry = buildPathRegistry()
    const miseRoot = path.join('/mock/userData', 'Toolchain', 'mise')

    expect(registry['feature.binary.data']).toBe(miseRoot)
    expect(registry['feature.binary.data.isolated.localappdata']).toBe(path.join(miseRoot, 'localappdata'))
    expect(registry['feature.binary.data.isolated.appdata']).toBe(path.join(miseRoot, 'appdata'))
  })

  it('keeps persisted MCP resource blobs in MEA Cowork Enterprise temporary storage', () => {
    const registry = buildPathRegistry()

    expect(registry['feature.mcp.resource_results.temp']).toBe(
      path.join('/mock/temp', 'MEACoworkEnterprise', 'mcp-resource-results')
    )
  })

  it('keeps the uv cache under Cherry home', () => {
    const registry = buildPathRegistry()
    const cacheRoot = path.join(registry['meacowork.home'], 'cache', 'uv')

    expect(path.relative(cacheRoot, registry['feature.binary.data.uv_cache'])).toMatch(/^[a-f0-9]{64}$/)
  })

  it('leaves uv cache materialization to binary management', () => {
    expect(shouldAutoEnsure('feature.binary.data.uv_cache')).toBe(false)
  })

  it('separates uv caches by resolved profile identity without copying a spaced suffix into the cache leaf', () => {
    const uvCache = (profile: string) => {
      getPathMock.mockImplementation((key) => (key === 'userData' ? profile : `/mock/${key}`))
      return buildPathRegistry()['feature.binary.data.uv_cache']
    }

    const first = uvCache('/profiles/first/Dev Oslo')
    expect(uvCache('/profiles/second/Dev Oslo')).not.toBe(first)
    expect(uvCache('/profiles/first/./Dev Oslo')).toBe(first)
    expect(path.basename(first)).toMatch(/^[a-f0-9]{64}$/)
    expect(path.relative(path.join(buildPathRegistry()['meacowork.home'], 'cache', 'uv'), first)).not.toMatch(/\s/u)
  })

  it('keeps persisted MCP resource blobs in Cherry temporary storage', () => {
    const registry = buildPathRegistry()

    expect(registry['feature.mcp.resource_results.temp']).toBe(path.join(registry['app.temp'], 'mcp-resource-results'))
  })

  it('stores active traces under userData Runtime and keeps the old path cleanup-only', () => {
    const registry = buildPathRegistry()

    expect(registry['feature.trace']).toBe(path.join('/mock/userData', 'Runtime', 'trace'))
    expect(registry['v1.trace']).toBe(path.join(registry['meacowork.home'], 'trace'))
    expect(shouldAutoEnsure('feature.trace')).toBe(true)
    expect(shouldAutoEnsure('v1.trace')).toBe(false)
  })

  it('keeps the old CLI install root cleanup-only', () => {
    const registry = buildPathRegistry()

    expect(registry['v1.cli.install']).toBe(path.join(registry['meacowork.home'], 'install'))
    expect(shouldAutoEnsure('v1.cli.install')).toBe(false)
  })

  it('keeps the root database and Claude config cleanup-only', () => {
    const registry = buildPathRegistry()

    expect(registry['v1.database.file']).toBe(path.join('/mock/userData', 'cherrystudio.sqlite'))
    expect(registry['v1.agents.claude']).toBe(path.join('/mock/userData', '.claude'))
    expect(shouldAutoEnsure('v1.database.file')).toBe(false)
    expect(shouldAutoEnsure('v1.agents.claude')).toBe(false)
  })

  it('falls back when Electron cannot resolve an optional user system path', () => {
    getPathMock.mockImplementation((key: string) => {
      if (key === 'documents') {
        throw new Error("Failed to get 'documents' path")
      }
      return `/mock/${key}`
    })

    const registry = buildPathRegistry()

    expect(registry['sys.documents']).toBe(path.join(os.homedir(), 'Documents'))
    expect(registry['sys.downloads']).toBe('/mock/downloads')
    expect(registry['sys.desktop']).toBe('/mock/desktop')
  })

  it('registers the Cherry Assistant product manifest inside bundled resources', () => {
    const registry = buildPathRegistry()

    expect(registry['feature.agents.assistant.manifest.file']).toBe(
      path.join('/mock/app', 'resources', 'builtin-agents', 'meacowork-assistant', 'product-manifest.json')
    )
  })

  it('keeps Dia and Comet profiles separate from Chrome without creating external directories', () => {
    const registry = buildPathRegistry()
    expect(registry['external.browser.dia']).toBe(path.join(os.homedir(), 'Library/Application Support/Dia/User Data'))
    expect(registry['external.browser.comet']).toBe(
      process.platform === 'win32'
        ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'Perplexity/Comet/User Data')
        : path.join(os.homedir(), 'Library/Application Support/Comet')
    )
    for (const browser of ['dia', 'comet'] as const) {
      expect(registry[`external.browser.${browser}`]).not.toBe(registry['external.browser.chrome'])
      expect(shouldAutoEnsure(`external.browser.${browser}`)).toBe(false)
    }
  })

  it('locates standard Vivaldi, Opera and Chromium data in their platform directories', () => {
    vi.spyOn(os, 'homedir').mockReturnValue('/browser-owner')
    vi.stubEnv('LOCALAPPDATA', '/local')
    vi.stubEnv('APPDATA', '/roaming')
    vi.stubEnv('XDG_CONFIG_HOME', '/config')
    try {
      const expected =
        process.platform === 'darwin'
          ? [
              '/browser-owner/Library/Application Support/Vivaldi',
              '/browser-owner/Library/Application Support/com.operasoftware.Opera',
              '/browser-owner/Library/Application Support/Chromium'
            ]
          : process.platform === 'win32'
            ? ['/local/Vivaldi/User Data', '/roaming/Opera Software/Opera Stable', '/local/Chromium/User Data']
            : ['/config/vivaldi', '/config/opera', '/config/chromium']
      const registry = buildPathRegistry()
      expect(
        (['vivaldi', 'opera', 'chromium'] as const).map((browser) => registry[`external.browser.${browser}`])
      ).toEqual(expected.map((directory) => path.normalize(directory)))
      for (const browser of ['vivaldi', 'opera', 'chromium'] as const)
        expect(shouldAutoEnsure(`external.browser.${browser}`)).toBe(false)
    } finally {
      vi.restoreAllMocks()
      vi.unstubAllEnvs()
    }
  })

  it('uses the shared user-owned DeepSeek Harness home', () => {
    const registry = buildPathRegistry()
    expect(registry['external.deepseek_harness.config']).toBe(path.join(os.homedir(), '.dsh'))
  })

  it('registers standalone Pi settings as external data', () => {
    expect(buildPathRegistry()['external.pi.settings_file']).toBe(
      path.join(os.homedir(), '.pi', 'agent', 'settings.json')
    )
    expect(shouldAutoEnsure('external.pi.settings_file')).toBe(false)
  })

  it('registers the platform-native default Hermes home as external data', () => {
    const registry = buildPathRegistry()
    const windowsBase = process.env.LOCALAPPDATA?.trim() || path.join(os.homedir(), 'AppData', 'Local')
    const expected =
      process.platform === 'win32' ? path.join(windowsBase, 'hermes') : path.join(os.homedir(), '.hermes')

    expect(registry['external.hermes.default_home']).toBe(expected)
    expect(shouldAutoEnsure('external.hermes.default_home')).toBe(false)
  })

  it('isolates the managed DeepSeek Harness workspace from the user home', () => {
    const registry = buildPathRegistry()
    expect(registry['feature.deepseek_harness.workspace']).toBe(
      path.join('/mock/userData', 'Data', 'DeepSeekHarness', 'Workspace')
    )
    expect(shouldAutoEnsure('feature.deepseek_harness.workspace')).toBe(true)
  })

  it('exposes the mini app package root under userData/Data', () => {
    expect(buildPathRegistry()['feature.mini_app.packages']).toBe(
      path.join('/mock/userData', 'Data', 'MiniApps', 'packages')
    )
  })

  it('keeps mini app data OUTSIDE the package tree', () => {
    // `packages/<id>` is wholesale-renamed on update and hashed by `hashTree`; a save
    // file inside it would die with the next update and churn `contentHash` per write.
    expect(buildPathRegistry()['feature.mini_app.data']).toBe(path.join('/mock/userData', 'Data', 'MiniApps', 'data'))
  })

  it('exposes the publish journal directory as its own key', () => {
    // Its own key, not a filename under `packages`: the journal is a DIRECTORY of per-app
    // files, and `getPath`'s filename argument names a file, not a subtree.
    expect(buildPathRegistry()['feature.mini_app.publish_journal']).toBe(
      path.join('/mock/userData', 'Data', 'MiniApps', '.publish-journal')
    )
  })

  it('ships builtin packages inside the bundle and never auto-creates them', () => {
    expect(buildPathRegistry()['feature.mini_app.builtin']).toBe(path.join('/mock/app/resources', 'builtin-mini-apps'))
    expect(buildPathRegistry()['feature.mini_app.logs']).toBe(path.join('/mock/logs', 'mini-apps'))
    // Same reason `feature.agents.builtin` is in NO_ENSURE: a signed, read-only tree.
    expect(shouldAutoEnsure('feature.mini_app.builtin')).toBe(false)
  })

  it('keeps Antigravity session data in a Cherry-owned isolated directory', () => {
    const registry = buildPathRegistry()

    expect(registry['feature.cli.antigravity.root']).toBe(path.join('/mock/userData', 'Data', 'CodeCli', 'Antigravity'))
    expect(shouldAutoEnsure('feature.cli.antigravity.root')).toBe(true)
    // The settings file must sit under the dir handed to the CLI as `--gemini_dir`,
    // in the fixed `antigravity-cli/` subdir the binary itself resolves.
    expect(registry['feature.cli.antigravity.settings.file']).toBe(
      path.join(registry['feature.cli.antigravity.root'], 'antigravity-cli', 'settings.json')
    )
    expect(shouldAutoEnsure('feature.cli.antigravity.settings.file')).toBe(true)
  })
})

describe('pathRegistry.shouldAutoEnsure', () => {
  describe('cherry-owned directories — should auto-ensure', () => {
    it('returns true for meacowork.bin', () => {
      expect(shouldAutoEnsure('meacowork.bin')).toBe(true)
    })

    it('returns true for meacowork.config', () => {
      expect(shouldAutoEnsure('meacowork.config')).toBe(true)
    })

    it('returns true for meacowork.home', () => {
      expect(shouldAutoEnsure('meacowork.home')).toBe(true)
    })

    it('returns true for app.userdata (cherry-owned, no opt-out)', () => {
      expect(shouldAutoEnsure('app.userdata')).toBe(true)
    })

    it('returns true for the cherry-owned sub-key app.userdata.data', () => {
      expect(shouldAutoEnsure('app.userdata.data')).toBe(true)
    })

    it('returns true for the new app.session.cache key', () => {
      expect(shouldAutoEnsure('app.session.cache')).toBe(true)
    })

    it('returns true for feature.notes.data', () => {
      expect(shouldAutoEnsure('feature.notes.data')).toBe(true)
    })

    it('returns true for feature.files.data', () => {
      expect(shouldAutoEnsure('feature.files.data')).toBe(true)
    })

    it('returns true for the provider registry override (writable, not opted out)', () => {
      // The remote-updated override dir under Runtime is Cherry-owned and
      // writable — unlike the read-only bundled feature.provider_registry.data.
      expect(shouldAutoEnsure('feature.provider_registry.override')).toBe(true)
    })

    it('returns true for feature.mcp', () => {
      expect(shouldAutoEnsure('feature.mcp')).toBe(true)
    })

    it('returns true for feature.file_processing.temp', () => {
      expect(shouldAutoEnsure('feature.file_processing.temp')).toBe(true)
    })

    it('returns true for the Agent data root', () => {
      expect(shouldAutoEnsure('feature.agents.data')).toBe(true)
    })

    it('returns true for feature.agents.skills (now that its value is fixed)', () => {
      // Value was corrected from MEACOWORK_HOME/skills (the old orphan value)
      // to appUserDataData/Skills. The shouldAutoEnsure rule itself is
      // unchanged — it's not in NO_ENSURE — but exercising it here makes
      // the rename visible in the test suite.
      expect(shouldAutoEnsure('feature.agents.skills')).toBe(true)
    })
  })

  describe('cherry-owned files — should auto-ensure (Application.getPath ensures the dirname)', () => {
    // shouldAutoEnsure does not branch on file vs directory — that
    // distinction is handled at the Application.getPath layer via
    // `key.endsWith('file')`. The data rule simply says "this key is
    // not opted out". So the assertion below holds for both directory
    // and file keys that are not in NO_ENSURE.

    it('returns true for the new feature.version_log.file key', () => {
      expect(shouldAutoEnsure('feature.version_log.file')).toBe(true)
    })

    it('returns true for app.database.file', () => {
      expect(shouldAutoEnsure('app.database.file')).toBe(true)
    })

    it('returns true for the new feature.copilot.token_file key', () => {
      expect(shouldAutoEnsure('feature.copilot.token_file')).toBe(true)
    })

    it('returns true for the new feature.mcp.memory_file key', () => {
      expect(shouldAutoEnsure('feature.mcp.memory_file')).toBe(true)
    })
  })

  describe('sys.* prefix — never auto-ensure (OS-managed directories)', () => {
    it('returns false for sys.home', () => {
      expect(shouldAutoEnsure('sys.home')).toBe(false)
    })

    it('returns false for sys.downloads (covered by sys. prefix, not an exact entry)', () => {
      expect(shouldAutoEnsure('sys.downloads')).toBe(false)
    })

    it('returns false for sys.documents', () => {
      expect(shouldAutoEnsure('sys.documents')).toBe(false)
    })

    it('returns false for sys.appdata', () => {
      expect(shouldAutoEnsure('sys.appdata')).toBe(false)
    })

    it('returns false for sys.appdata.autostart (multi-segment under the sys. prefix)', () => {
      // Verifies the prefix match works on deeper nesting too — a key
      // like 'sys.appdata.autostart' must match the 'sys.' entry, not
      // require its own exact entry.
      expect(shouldAutoEnsure('sys.appdata.autostart')).toBe(false)
    })
  })

  describe('external.* prefix — never auto-ensure (third-party tool dirs)', () => {
    it('returns false for external.openclaw.config', () => {
      expect(shouldAutoEnsure('external.openclaw.config')).toBe(false)
    })

    it('returns false for the new external.obsidian.config_file key', () => {
      // Obsidian's config file lives in a directory that Cherry must
      // never create — Obsidian itself owns it. This is the canonical
      // case for the external.* prefix opt-out.
      expect(shouldAutoEnsure('external.obsidian.config_file')).toBe(false)
    })
  })

  describe('NO_ENSURE exact keys — read-only build artifacts', () => {
    it('returns false for the system-workspace root so DataApi can store paths without creating directories', () => {
      expect(shouldAutoEnsure('feature.agents.system_workspaces')).toBe(false)
    })

    it('returns false for app.exe_file', () => {
      expect(shouldAutoEnsure('app.exe_file')).toBe(false)
    })

    it('returns false for app.root', () => {
      expect(shouldAutoEnsure('app.root')).toBe(false)
    })

    it('returns false for app.install', () => {
      expect(shouldAutoEnsure('app.install')).toBe(false)
    })

    it('returns false for app.extra_resources (electron-builder extraResources root)', () => {
      expect(shouldAutoEnsure('app.extra_resources')).toBe(false)
    })

    it('returns false for app.root.resources (bundled asar-internal resources root)', () => {
      expect(shouldAutoEnsure('app.root.resources')).toBe(false)
    })

    it('returns false for app.root.resources.scripts', () => {
      expect(shouldAutoEnsure('app.root.resources.scripts')).toBe(false)
    })

    it('returns false for app.root.resources.binaries', () => {
      expect(shouldAutoEnsure('app.root.resources.binaries')).toBe(false)
    })

    it('returns false for app.database.migrations (packaged read-only path)', () => {
      expect(shouldAutoEnsure('app.database.migrations')).toBe(false)
    })

    it('returns false for the bundled Cherry Assistant product manifest', () => {
      expect(shouldAutoEnsure('feature.agents.assistant.manifest.file')).toBe(false)
    })

    it('does not auto-create the persist:webview session directory', () => {
      const registry = buildPathRegistry()

      expect(registry['app.session.webview']).toBe(path.join('/mock/sessionData', 'Partitions', 'webview'))
      expect(shouldAutoEnsure('app.session.webview')).toBe(false)
    })
  })

  describe('app.* keys NOT in NO_ENSURE — should auto-ensure', () => {
    // Sanity check that the exact-key opt-outs are not over-broad: any
    // app.* key that is not specifically listed must still auto-ensure.
    // Catches accidental over-matching of the NO_ENSURE table.

    it('returns true for app.logs (Electron logs dir, Cherry-owned)', () => {
      expect(shouldAutoEnsure('app.logs')).toBe(true)
    })

    it('returns true for app.crash_dumps', () => {
      expect(shouldAutoEnsure('app.crash_dumps')).toBe(true)
    })

    it('returns true for app.session', () => {
      expect(shouldAutoEnsure('app.session')).toBe(true)
    })

    it('returns true for app.temp', () => {
      expect(shouldAutoEnsure('app.temp')).toBe(true)
    })
  })
})
