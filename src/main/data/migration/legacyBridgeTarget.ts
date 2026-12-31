import semver from 'semver'

import type { AppEdition } from '@shared/types/appEdition'

import configuredTargets from './legacyBridgeTargets.json'

export const LEGACY_PREREQUISITE_VERSION = '1.9.12'
export const LEGACY_UPGRADE_VERSION = '2.2.2'
export type LegacyBridgeVersion = typeof LEGACY_PREREQUISITE_VERSION | typeof LEGACY_UPGRADE_VERSION

export type LegacyLinuxPackageType = 'AppImage' | 'deb' | 'rpm'

export interface LegacyBridgeTarget {
  version: LegacyBridgeVersion
  edition: AppEdition
  platform: string
  arch: string
  url: string
  sha512: string
  size?: number
  releaseDate: string
}

// MEA:legacy-migration MEA Cowork ships no legacy installation packages.
const targets: readonly LegacyBridgeTarget[] = configuredTargets

export function findLegacyBridgeTarget(
  edition: AppEdition,
  platform: string,
  arch: string,
  linuxPackageType: LegacyLinuxPackageType = 'AppImage',
  portable = false,
  version: LegacyBridgeVersion = LEGACY_UPGRADE_VERSION
): LegacyBridgeTarget | undefined {
  return targets.find(
    (target) =>
      target.version === version &&
      target.edition === edition &&
      target.platform === platform &&
      target.arch === arch &&
      (platform !== 'linux' || target.url.endsWith(`.${linuxPackageType}`)) &&
      (platform !== 'win32' || target.url.endsWith(portable ? '-portable.exe' : '-setup.exe'))
  )
}

export function getLegacyBridgeVersion(history: string, platform: string): LegacyBridgeVersion | undefined {
  const os = { darwin: 'mac', win32: 'win', linux: 'linux' }[platform]
  if (!os) return undefined
  let lastTimestamp = -Infinity
  let lastLegacyVersion: string | undefined
  for (const line of history.trim().split('\n')) {
    const [version, recordedOs, environment, packaged, mode, timestamp, extra] = line.trim().split('|')
    const time = Date.parse(timestamp)
    if (
      extra !== undefined ||
      !semver.valid(version) ||
      semver.prerelease(version) ||
      recordedOs !== os ||
      environment !== 'prod' ||
      packaged !== 'packaged' ||
      (mode !== 'install' && !(platform === 'win32' && mode === 'portable')) ||
      !Number.isFinite(time) ||
      time < lastTimestamp
    )
      return undefined
    lastTimestamp = time
    if (semver.major(version) === 1) lastLegacyVersion = version
  }
  if (lastLegacyVersion) {
    return semver.gte(lastLegacyVersion, LEGACY_PREREQUISITE_VERSION)
      ? LEGACY_UPGRADE_VERSION
      : LEGACY_PREREQUISITE_VERSION
  }
  return undefined
}
