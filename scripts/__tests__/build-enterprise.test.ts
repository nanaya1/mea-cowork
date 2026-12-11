import { spawnSync, type SpawnSyncOptions } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { parseArguments, runEnterpriseBuild } from '../build-enterprise'

const projectRoot = path.join(import.meta.dirname, '..', '..')

describe('enterprise customer packaging', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each([
    ['pnpm forwards the separator', ['huali', '--', '--win', '--x64']],
    ['pnpm consumes the separator', ['huali', '--win', '--x64']]
  ])('accepts one customer, platform and architecture when %s', (_name, args) => {
    expect(parseArguments(args)).toEqual({
      company: 'huali',
      builderArgs: ['--win', '--x64']
    })
  })

  it.each([
    [[], 'Usage'],
    [['../huali', '--', '--win'], 'Usage'],
    [['huali', '--', '--win', '--mac'], 'exactly one platform'],
    [['huali', '--', '--win', '--x64', '--arm64'], 'at most one architecture']
  ])('rejects ambiguous or unsafe arguments: %j', (args, message) => {
    expect(() => parseArguments(args)).toThrow(message)
  })

  it('adds the customer identifier to every artifact name', async () => {
    vi.stubEnv('MEA_ENTERPRISE_COMPANY', 'huali')
    vi.resetModules()
    const { default: config } = await import('../../electron-builder.enterprise.config.cjs')

    expect(config.extends).toBe('./electron-builder.yml')
    for (const target of ['win', 'nsis', 'portable', 'mac', 'linux']) {
      expect(config[target].artifactName).toMatch(/^MEA-Cowork-Enterprise-huali-/)
    }
  })

  it('loads the selected environment for compilation and packaging', () => {
    const spawn = vi.fn((_command: string, _args: string[], _options: Record<string, unknown>) => ({ status: 0 }))

    expect(
      runEnterpriseBuild({
        projectRoot,
        company: 'example',
        builderArgs: ['--win', '--x64'],
        spawn
      })
    ).toBe(0)

    const prefix = process.platform === 'win32' ? ['/d', '/s', '/c', 'pnpm'] : []
    const dotenv = [
      'exec',
      'dotenv',
      '-e',
      path.join(projectRoot, '.env.example'),
      '--override',
      '-v',
      'CHERRY_EDITION=global',
      '-v',
      'MEA_ENTERPRISE_COMPANY=example',
      '--'
    ]
    expect(spawn.mock.calls.map((call) => call[1])).toEqual([
      [...prefix, 'run', 'typecheck'],
      [...prefix, ...dotenv, 'electron-vite', 'build'],
      [...prefix, 'run', 'build:utility-process'],
      [...prefix, ...dotenv, 'electron-builder', '--config', 'electron-builder.enterprise.config.cjs', '--win', '--x64']
    ])
    for (const call of spawn.mock.calls) {
      expect(call[0]).toBe(process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : 'pnpm')
      expect(call[2].env).toMatchObject({ CHERRY_EDITION: 'global', MEA_ENTERPRISE_COMPANY: 'example' })
      expect(call[2].shell).toBeUndefined()
    }
  })

  it('uses the selected customer values even when the parent process has conflicting configuration', () => {
    vi.stubEnv('MAIN_VITE_ORG_SERVER_BASE_URL', 'https://other-customer.invalid')
    const root = mkdtempSync(path.join(tmpdir(), 'enterprise-build-'))
    const dotenvCli = createRequire(import.meta.url).resolve('dotenv-cli/cli.js')
    const environments: unknown[] = []

    try {
      writeFileSync(
        path.join(root, '.env.customer'),
        'MAIN_VITE_ORG_SERVER_BASE_URL=https://selected-customer.invalid\nCHERRY_EDITION=cn\nMEA_ENTERPRISE_COMPANY=other\n'
      )
      const result = runEnterpriseBuild({
        projectRoot: root,
        company: 'customer',
        builderArgs: ['--win'],
        spawn: (_command: string, args: string[], options: SpawnSyncOptions) => {
          const start = args.indexOf('dotenv')
          if (start === -1) return { status: 0 }

          const child = spawnSync(
            process.execPath,
            [
              dotenvCli,
              ...args.slice(start + 1, args.indexOf('--') + 1),
              process.execPath,
              '-p',
              'JSON.stringify([process.env.MAIN_VITE_ORG_SERVER_BASE_URL, process.env.CHERRY_EDITION, process.env.MEA_ENTERPRISE_COMPANY])'
            ],
            { ...options, stdio: 'pipe', encoding: 'utf8' }
          )
          expect(child.status, child.stderr).toBe(0)
          environments.push(JSON.parse(child.stdout))
          return child
        }
      })

      expect(result).toBe(0)
      expect(environments).toEqual([
        ['https://selected-customer.invalid', 'global', 'customer'],
        ['https://selected-customer.invalid', 'global', 'customer']
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('stops before compilation when typecheck fails', () => {
    const spawn = vi.fn((_command: string, _args: string[], _options: Record<string, unknown>) => ({ status: 7 }))

    expect(
      runEnterpriseBuild({
        projectRoot,
        company: 'example',
        builderArgs: ['--win', '--x64'],
        spawn
      })
    ).toBe(7)
    expect(spawn).toHaveBeenCalledTimes(1)
  })
})
