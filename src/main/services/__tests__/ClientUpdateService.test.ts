import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type * as ClientInstaller from '../clientInstaller'
import { installerTrust, pkgSigner } from '../clientInstaller'
import { ClientUpdateService, readInstalledVersionCode, updateServiceRoot } from '../ClientUpdateService'

const mock = vi.hoisted(() => ({
  root: '',
  show: vi.fn(),
  broadcast: vi.fn(),
  restart: vi.fn(),
  installed: vi.fn(),
  quit: vi.fn(),
  confirm: vi.fn(),
  launch: vi.fn()
}))
vi.mock('@application', () => ({
  application: {
    quitForInstalledUpdate: mock.restart,
    quit: mock.quit,
    get: () => ({ broadcastToType: mock.broadcast, get: () => true })
  }
}))
vi.mock('../clientInstaller', async (importOriginal) => ({
  ...(await importOriginal<typeof ClientInstaller>()),
  confirmInstaller: mock.confirm,
  installedMacVersion: mock.installed,
  openInstaller: mock.launch
}))
vi.mock('electron', () => ({
  app: { isPackaged: true, getVersion: () => '1.0.2', getAppPath: () => mock.root, getPath: () => mock.root },
  shell: { showItemInFolder: mock.show }
}))
vi.mock('@main/utils/appEdition', () => ({ getAppEdition: () => 'global' }))
const cfg = () => ({
  platform: 'windows',
  arch: 'x64',
  root: 'https://example.org/context/',
  code: 12,
  cache: join(mock.root, 'policy.json')
})
const request = vi.fn()
function policy(mode = 'OPTIONAL') {
  const pkg = {
    id: 31,
    platform: 'windows',
    arch: 'x64',
    packageType: 'exe',
    fileSize: 3,
    sha256: createHash('sha256').update('abc').digest('hex'),
    downloadPath: 'api/v1/client/version/download?packageId=31'
  }
  return Response.json({
    code: 200,
    data: {
      ...cfg(),
      channel: 'stable',
      currentVersionCode: 12,
      serverInstanceId: 'one',
      available: true,
      minSupportedVersionCode: mode === 'REQUIRED' ? 13 : 10,
      updateMode: mode,
      latest: { versionName: '1.0.3', versionCode: 13, defaultPackageId: 31, packages: [pkg], releaseNotes: 'notes' }
    }
  })
}
function binary() {
  return new Response('abc', { headers: { 'content-length': '3', 'content-type': 'application/octet-stream' } })
}
beforeEach(async () => {
  mock.root = await mkdtemp(join(tmpdir(), 'mea-updater-'))
  request.mockReset()
  mock.show.mockClear()
  mock.confirm.mockReset()
  mock.quit.mockReset()
  mock.launch.mockReset()
  vi.stubGlobal('fetch', request)
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(mock.root, { recursive: true, force: true })
})
it('checks without downloading, validates again before reveal and detects local modification', async () => {
  const service = new ClientUpdateService(cfg)
  request.mockResolvedValueOnce(policy())
  const { target, phase } = await service.run({ action: 'check' })
  expect(phase).toBe('available')
  expect(request).toHaveBeenCalledTimes(1)
  request.mockResolvedValueOnce(policy()).mockResolvedValueOnce(binary())
  expect((await service.run({ action: 'download', target })).phase).toBe('ready')
  expect(request.mock.calls[2][0]).toBe('https://example.org/context/api/v1/client/version/download?packageId=31')
  request.mockResolvedValueOnce(policy())
  await service.run({ action: 'reveal', target })
  expect(mock.show).toHaveBeenCalledOnce()
  await writeFile(mock.show.mock.calls[0][0], 'bad')
  request.mockResolvedValueOnce(policy())
  expect((await service.run({ action: 'reveal', target })).phase).toBe('error')
  expect(mock.show).toHaveBeenCalledOnce()
})
it('restores automatic download on startup without launching the installer', async () => {
  await new ClientUpdateService(cfg).run({ action: 'autoDownload', enabled: true })
  request.mockResolvedValueOnce(policy()).mockResolvedValueOnce(binary())
  const state = await new ClientUpdateService(cfg).run({ action: 'startup' })
  expect(state).toMatchObject({ phase: 'ready', autoDownload: true, received: 3 })
  expect(mock.confirm).not.toHaveBeenCalled()
  expect(mock.launch).not.toHaveBeenCalled()
})
it('retains mandatory policy offline across restart', async () => {
  request.mockResolvedValueOnce(policy('REQUIRED'))
  expect((await new ClientUpdateService(cfg).run({ action: 'startup' })).required).toBe(true)
  request.mockRejectedValueOnce(Error('offline'))
  expect(await new ClientUpdateService(cfg).run({ action: 'startup' })).toMatchObject({
    phase: 'error',
    required: true
  })
})
it('does not reveal a withdrawn release', async () => {
  const service = new ClientUpdateService(cfg)
  request.mockResolvedValueOnce(policy()).mockResolvedValueOnce(policy()).mockResolvedValueOnce(binary())
  const { target } = await service.run({ action: 'check' })
  await service.run({ action: 'download', target })
  request.mockResolvedValueOnce(
    Response.json({
      code: 200,
      data: { ...cfg(), channel: 'stable', serverInstanceId: 'one', currentVersionCode: 12, available: false }
    })
  )
  expect((await service.run({ action: 'reveal', target })).phase).toBe('current')
  expect(mock.show).not.toHaveBeenCalled()
})

it.each([1, 42, 2147483647])('reads independent release code %s from installed metadata', async (versionCode) => {
  await writeFile(join(mock.root, 'package.json'), JSON.stringify({ version: '2.2.3', versionCode }))
  expect(readInstalledVersionCode()).toBe(versionCode)
})
it.each([null, undefined, 0, -1, 1.5, 2147483648, '20203'])(
  'rejects invalid embedded code %s without contacting the server',
  async (versionCode) => {
    await writeFile(join(mock.root, 'package.json'), JSON.stringify({ version: '2.2.3', versionCode }))
    expect(await new ClientUpdateService().run({ action: 'check' })).toMatchObject({
      phase: 'error',
      message: expect.stringContaining('版本码')
    })
    expect(request).not.toHaveBeenCalled()
  }
)

it.each(['http://192.168.1.10:8080/context', 'http://updates.internal', 'https://example.org/context'])(
  'accepts update root %s without a protocol flag',
  (root) => {
    expect(updateServiceRoot(root + '//')).toBe(root + '/')
  }
)
it.each([
  'ftp://example.org',
  'file:///tmp/test',
  'http://user:pass@example.org',
  'http://example.org/?a=1',
  'https://example.org/#fragment'
])('rejects invalid update root %s', (root) => {
  expect(() => updateServiceRoot(root)).toThrow()
})
it('accepts an unsigned pair only when no publisher is required', () => {
  expect(installerTrust('', '')).toBe('unsigned')
  expect(installerTrust('TEAM', 'TEAM')).toBe('verified')
  expect(installerTrust('', 'TEAM', 'TEAM')).toBe('verified')
  expect(() => installerTrust('TEAM', '')).toThrow()
  expect(() => installerTrust('', 'OTHER')).toThrow()
  expect(() => installerTrust('TEAM', 'OTHER')).toThrow()
  expect(pkgSigner('   Status: no signature', 1)).toBe('')
  expect(() => pkgSigner('Status: invalid signature', 1)).toThrow()
  expect(
    pkgSigner('Status: signed by a certificate trusted by macOS\n  1. Developer ID Installer: Example (ABC1234567)', 0)
  ).toBe('ABC1234567')
})
it.each(['cancel', 'invalid', 'withdraw', 'launchFailure', 'success'])(
  'guards Windows installer launch: %s',
  async (scenario) => {
    const service = new ClientUpdateService(cfg)
    request
      .mockResolvedValueOnce(policy())
      .mockResolvedValueOnce(policy())
      .mockResolvedValueOnce(binary())
      .mockResolvedValueOnce(policy())
    const { target } = await service.run({ action: 'check' })
    await service.run({ action: 'download', target })
    if (scenario === 'invalid') mock.confirm.mockRejectedValueOnce(Error('signature'))
    else mock.confirm.mockResolvedValueOnce(scenario !== 'cancel')
    if (scenario === 'launchFailure') mock.launch.mockRejectedValueOnce(Error('launch'))
    request.mockResolvedValueOnce(
      scenario === 'withdraw'
        ? Response.json({
            code: 200,
            data: { ...cfg(), channel: 'stable', serverInstanceId: 'one', currentVersionCode: 12, available: false }
          })
        : policy()
    )
    await service.run({ action: 'install', target })
    expect(mock.launch).toHaveBeenCalledTimes(['success', 'launchFailure'].includes(scenario) ? 1 : 0)
    expect(mock.quit).toHaveBeenCalledTimes(scenario === 'success' ? 1 : 0)
  }
)
it.each([true, false])('waits for the macOS receipt and installed version unless stopped: %s', async (stop) => {
  const service = new ClientUpdateService(() => ({ ...cfg(), platform: 'macos' }))
  const data = await policy().json()
  data.data.platform = 'macos'
  Object.assign(data.data.latest.packages[0], { platform: 'macos', packageType: 'pkg' })
  request.mockImplementation(async (url: string) => (url.includes('download?') ? binary() : Response.json(data)))
  mock.confirm.mockResolvedValue(true)
  mock.restart.mockClear()
  mock.installed.mockReset().mockResolvedValueOnce(false).mockResolvedValue(true)
  const { target } = await service.run({ action: 'check' })
  await service.run({ action: 'download', target })
  vi.useFakeTimers()
  try {
    expect((await service.run({ action: 'install', target })).phase).toBe('installing')
    await vi.advanceTimersByTimeAsync(3000)
    expect(mock.restart).not.toHaveBeenCalled()
    if (stop) await service.run({ action: 'stop_waiting' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(mock.restart).toHaveBeenCalledTimes(stop ? 0 : 1)
  } finally {
    vi.useRealTimers()
  }
})

it('keeps optional dismissals across startup calls but never persists them or hides mandatory updates', async () => {
  const service = new ClientUpdateService(cfg)
  request.mockImplementation(() => Promise.resolve(policy()))
  const { target } = await service.run({ action: 'startup' })
  await service.run({ action: 'dismiss', target })
  expect((await service.run({ action: 'startup' })).reminderDismissed).toBe(true)
  expect((await new ClientUpdateService(cfg).run({ action: 'startup' })).reminderDismissed).toBe(false)
  request.mockResolvedValueOnce(policy('REQUIRED'))
  expect(await service.run({ action: 'check' })).toMatchObject({ required: true, reminderDismissed: false })
})

it('remembers deferral independently from the available update across renderer reloads', async () => {
  const service = new ClientUpdateService(cfg)
  request.mockResolvedValueOnce(policy()).mockResolvedValueOnce(policy()).mockResolvedValueOnce(binary())
  const { target } = await service.run({ action: 'startup' })
  await service.run({ action: 'dismiss', target })
  expect(await service.run({ action: 'download', target })).toMatchObject({ phase: 'ready', reminderDismissed: false })
  await service.run({ action: 'dismiss_ready', target })
  expect(await service.run({ action: 'startup' })).toMatchObject({ phase: 'ready', reminderDismissed: true })
  request.mockResolvedValueOnce(policy('REQUIRED'))
  expect(await service.run({ action: 'check' })).toMatchObject({ required: true, reminderDismissed: false })
})
