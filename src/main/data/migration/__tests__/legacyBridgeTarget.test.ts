import { describe, expect, it } from 'vitest'

import { findLegacyBridgeTarget, getLegacyBridgeVersion } from '../legacyBridgeTarget'

const record = (version: string, time = '2026-09-01T00:00:00.000Z') => `${version}|mac|prod|packaged|install|${time}`

describe('bridge installation eligibility', () => {
  it('requires a recorded compatible v1 launch, even after an interrupted v2 launch', () => {
    expect(getLegacyBridgeVersion(record('1.9.12'), 'darwin')).toBe('2.2.2')
    expect(
      getLegacyBridgeVersion(`${record('1.9.12')}\n${record('2.2.2', '2026-10-01T00:00:00.000Z')}`, 'darwin')
    ).toBe('2.2.2')
    expect(getLegacyBridgeVersion(record('2.2.2'), 'darwin')).toBeUndefined()
    expect(
      getLegacyBridgeVersion(`${record('1.9.12')}\n${record('1.9.11', '2026-10-01T00:00:00.000Z')}`, 'darwin')
    ).toBe('1.9.12')
  })

  it.each([
    '',
    '1.9.12',
    record('1.9.12-beta.1'),
    record('1.9.12', 'bad-date'),
    record('1.9.12').replace('|install|', '|portable|'),
    `${record('1.9.12')}\nbroken`
  ])('does not guess compatibility from %s', (history) => {
    expect(getLegacyBridgeVersion(history, 'darwin')).toBeUndefined()
  })

  it('does not reuse a different OS history or accept conflicting chronological records', () => {
    expect(getLegacyBridgeVersion(record('1.9.12'), 'win32')).toBeUndefined()
    expect(
      getLegacyBridgeVersion(`${record('1.9.12')}\n${record('1.9.13', '2026-08-01T00:00:00.000Z')}`, 'darwin')
    ).toBeUndefined()
  })

  it.each(['global', 'cn'] as const)('has no migration downloads for %s', (edition) => {
    for (const arch of ['x64', 'arm64']) {
      for (const version of ['1.9.12', '2.2.2'] as const) {
        expect(findLegacyBridgeTarget(edition, 'darwin', arch, undefined, false, version)).toBeUndefined()
        for (const portable of [true, false]) {
          expect(findLegacyBridgeTarget(edition, 'win32', arch, undefined, portable, version)).toBeUndefined()
        }
        for (const format of ['deb', 'rpm', 'AppImage'] as const) {
          expect(findLegacyBridgeTarget(edition, 'linux', arch, format, false, version)).toBeUndefined()
        }
      }
    }
  })
})
