import { readFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { parse } from 'yaml'

import type { ProviderEdition } from '@cherrystudio/provider-registry'

import createChinaEditionConfig from '../../electron-builder.cn.config.cjs'
import { APP_EDITIONS, type AppEdition } from '../../src/shared/types/appEdition'
import {
  CHINA_EDITION,
  EDITIONS,
  getExpectedReleaseArtifacts,
  getReleaseChannel,
  GLOBAL_EDITION
} from '../release/edition'

const projectRoot = path.join(import.meta.dirname, '..', '..')
const packageMetadata = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8'))

describe('edition packaging', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('keeps application and release editions aligned with the registry contract', () => {
    expectTypeOf<AppEdition>().toEqualTypeOf<ProviderEdition>()
    expect(EDITIONS).toEqual(APP_EDITIONS)
  })

  it('injects the selected edition into the renderer build', async () => {
    vi.stubEnv('CHERRY_EDITION', CHINA_EDITION)
    vi.resetModules()
    const { default: electronViteConfig, resolveRendererEdition } = await import('../../electron.vite.config')
    const rendererDefine = (
      electronViteConfig as {
        renderer: { define: Record<string, string> }
      }
    ).renderer.define

    expect(resolveRendererEdition(undefined)).toBe(GLOBAL_EDITION)
    expect(resolveRendererEdition(' CN ')).toBe(CHINA_EDITION)
    expect(() => resolveRendererEdition('enterprise')).toThrow('Unsupported renderer edition: enterprise')
    expect(rendererDefine.__APP_EDITION__).toBe(JSON.stringify(CHINA_EDITION))
  })

  it('pins the renderer edition for build and preview entry points', () => {
    expect(packageMetadata.scripts.build).toContain('CHERRY_EDITION=global')
    expect(packageMetadata.scripts['build:cn']).toContain('CHERRY_EDITION=cn')
    expect(packageMetadata.scripts['start:cn']).toContain('CHERRY_EDITION=cn')
    expect(packageMetadata.scripts['start:cn']).toContain('pnpm start')
  })

  it('uses the China build entry point for every China package', () => {
    for (const scriptName of ['build:unpack:cn', 'build:win:cn', 'build:mac:cn', 'build:linux:cn']) {
      expect(packageMetadata.scripts[scriptName]).toContain('pnpm run build:cn')
    }
  })

  it.each([
    ['win', 'x64'],
    ['win', 'arm64'],
    ['mac', 'x64'],
    ['mac', 'arm64'],
    ['linux', 'x64'],
    ['linux', 'arm64']
  ])('provides a China edition %s %s package entry point', (platform, arch) => {
    const script = packageMetadata.scripts[`build:${platform}:${arch}:cn`]

    expect(script).toContain('pnpm run build:cn')
    expect(script).toContain('--config electron-builder.cn.config.cjs')
    expect(script).toContain(`--${platform}`)
    expect(script).toContain(`--${arch}`)
  })

  it('uses the independent 雪浪工匠 product and update identity', () => {
    const config = parse(readFileSync(path.join(projectRoot, 'electron-builder.yml'), 'utf8'))

    expect(config.win.executableName).toBe('MEA Cowork')
    expect(config.linux.executableName).toBe('MEACowork')
    expect(config.nsis.shortcutName).toBe('${productName}')
    expect(config.nsis.uninstallDisplayName).toBe('${productName}')
    expect({
      appId: config.appId,
      edition: config.extraMetadata?.cherryEdition,
      nsisGuid: config.nsis.guid,
      productName: config.productName,
      protocol: config.protocols[0].schemes[0],
      publish: config.publish,
      windowsArtifactName: config.win.artifactName
    }).toEqual({
      appId: 'com.meacowork.desktop',
      edition: GLOBAL_EDITION,
      nsisGuid: '845e0f97-161d-4a9e-919b-aa4d3665880d',
      productName: '雪浪工匠',
      protocol: 'meacowork',
      publish: undefined,
      windowsArtifactName: '${productName}-${version}-${arch}-setup.${ext}'
    })
  })

  it('changes only the package identity, edition marker, and update channel for the China edition', async () => {
    const config = await createChinaEditionConfig({
      packageMetadata: { value: Promise.resolve({ version: '2.1.0' }) }
    })

    expect(config).toEqual({
      extends: './electron-builder.yml',
      appId: 'com.meacowork.desktop.cn',
      extraMetadata: {
        cherryEdition: CHINA_EDITION
      },
      publish: expect.objectContaining({
        provider: 'generic',
        url: 'https://updates.meacowork.invalid',
        useMultipleRangeRequest: false,
        channel: 'latest-cn'
      })
    })
  })

  it('shares the global Electron application name used for userData', async () => {
    const config = await createChinaEditionConfig({
      packageMetadata: { value: Promise.resolve(packageMetadata) }
    })
    const chinaPackageMetadata = { ...packageMetadata, ...config.extraMetadata }

    expect(packageMetadata.productName ?? packageMetadata.name).toBe('MEACowork')
    expect(chinaPackageMetadata.productName ?? chinaPackageMetadata.name).toBe('MEACowork')
  })

  it.each([
    ['2.1.0', 'latest', 'latest-cn'],
    ['2.1.0-rc.1', 'rc', 'rc-cn'],
    ['2.1.0-beta.2', 'beta', 'beta-cn']
  ])('maps %s to separate global and China update channels', (version, globalChannel, chinaChannel) => {
    expect(getReleaseChannel(version, GLOBAL_EDITION)).toBe(globalChannel)
    expect(getReleaseChannel(version, CHINA_EDITION)).toBe(chinaChannel)
  })

  it('defines the complete China edition artifact contract', () => {
    expect(
      getExpectedReleaseArtifacts({
        edition: CHINA_EDITION,
        platform: 'linux',
        productName: '雪浪工匠',
        version: '2.1.0-rc.1'
      })
    ).toEqual({
      files: [
        '雪浪工匠-CN-2.1.0-rc.1-linux-x64.AppImage',
        '雪浪工匠-CN-2.1.0-rc.1-linux-x64.deb',
        '雪浪工匠-CN-2.1.0-rc.1-linux-x64.rpm',
        '雪浪工匠-CN-2.1.0-rc.1-linux-arm64.AppImage',
        '雪浪工匠-CN-2.1.0-rc.1-linux-arm64.deb',
        '雪浪工匠-CN-2.1.0-rc.1-linux-arm64.rpm'
      ],
      manifests: [
        {
          file: 'rc-cn-linux.yml',
          urls: ['雪浪工匠-CN-2.1.0-rc.1-linux-x64.AppImage']
        },
        {
          file: 'rc-cn-linux-arm64.yml',
          urls: ['雪浪工匠-CN-2.1.0-rc.1-linux-arm64.AppImage']
        }
      ]
    })
  })

  it('requires both macOS updater blockmaps', () => {
    expect(
      getExpectedReleaseArtifacts({
        edition: CHINA_EDITION,
        platform: 'mac',
        productName: '雪浪工匠',
        version: '2.1.0'
      }).files
    ).toEqual([
      '雪浪工匠-CN-2.1.0-mac-x64.zip',
      '雪浪工匠-CN-2.1.0-mac-x64.zip.blockmap',
      '雪浪工匠-CN-2.1.0-mac-arm64.zip',
      '雪浪工匠-CN-2.1.0-mac-arm64.zip.blockmap',
      '雪浪工匠-CN-2.1.0-mac-x64.dmg',
      '雪浪工匠-CN-2.1.0-mac-arm64.dmg'
    ])
  })
})
