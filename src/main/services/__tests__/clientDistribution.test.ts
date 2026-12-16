import { createHash } from 'node:crypto'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, it, expect } from 'vitest'

import { parsePolicy, transferPackage } from '../clientDistribution'

const sha256 = createHash('sha256').update('abc').digest('hex')
const pkg = {
  id: 41,
  platform: 'windows',
  arch: 'x64',
  packageType: 'exe',
  fileSize: 3,
  sha256,
  downloadPath: 'api/v1/client/version/download?packageId=41'
}
const latest = { versionCode: 12, versionName: '1.0.2', releaseNotes: 'notes', defaultPackageId: 41, packages: [pkg] }
function check(code: number, mode: string | null, extra = {}) {
  return parsePolicy(
    {
      code: 200,
      data: {
        channel: 'stable',
        platform: 'windows',
        arch: 'x64',
        serverInstanceId: 'a',
        available: true,
        currentVersionCode: code,
        minSupportedVersionCode: 10,
        updateMode: mode,
        latest,
        ...extra
      }
    },
    'windows',
    'x64',
    code
  )
}
describe('enterprise update policy', () => {
  it('uses the minimum and current version boundaries', () => {
    expect(check(9, 'REQUIRED').required).toBe(true)
    expect(check(10, 'OPTIONAL').required).toBe(false)
    expect(check(12, 'NONE').pkg).toBeUndefined()
    expect(check(13, 'AHEAD').pkg).toBeUndefined()
    expect(check(9, null, { available: false, latest: null }).message).toContain('暂未发布')
  })
  it('rejects invalid targets, conflicting policy and arbitrary URLs', () => {
    expect(() => check(10, 'REQUIRED')).toThrow()
    for (const delta of [
      { id: 42 },
      { platform: 'macos' },
      { arch: 'arm64' },
      { downloadPath: 'https://example.org' },
      { sha256: 'bad' },
      { packageType: 'zip' }
    ]) {
      expect(() => check(10, 'OPTIONAL', { latest: { ...latest, packages: [{ ...pkg, ...delta }] } })).toThrow()
    }
  })
  it('binds the package to its server and digest', () => {
    expect(check(10, 'OPTIONAL').target).not.toBe(check(10, 'OPTIONAL', { serverInstanceId: 'b' }).target)
  })
})
describe('manual installer', () => {
  it('requires a complete binary response and matching digest', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mea-check-'))
    const response = (data: string, type = 'application/octet-stream') =>
      new Response(data, { headers: { 'content-type': type, 'content-length': '3' } })
    const run = (r: Response, name: string, signal = new AbortController().signal) =>
      transferPackage(r, join(dir, name), 3, sha256, signal, () => {})
    try {
      await run(response('abc'), 'valid')
      expect(await readFile(join(dir, 'valid'), 'utf8')).toBe('abc')
      await expect(run(response('{}', 'application/json'), 'json')).rejects.toThrow()
      await expect(run(response('ab'), 'short')).rejects.toThrow()
      await expect(run(response('abcd'), 'long')).rejects.toThrow()
      await expect(run(response('abd'), 'corrupt')).rejects.toThrow()
      await expect(run(response('abc'), 'cancel', AbortSignal.abort())).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
