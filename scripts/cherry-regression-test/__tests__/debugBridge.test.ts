import type * as ChildProcess from 'node:child_process'

import { afterEach, vi } from 'vitest'

import { prepareWindowsCdpConnection } from '../debugBridge'
import type { AppRecord } from '../lifecycle'

const { evaluateCdpExpressionMock, execFileSyncMock } = vi.hoisted(() => ({
  evaluateCdpExpressionMock: vi.fn(),
  execFileSyncMock: vi.fn()
}))

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof ChildProcess>()),
  execFileSync: execFileSyncMock
}))
vi.mock('../cdpClient', () => ({ evaluateCdpExpression: evaluateCdpExpressionMock }))

vi.mock('../lifecycle', () => ({
  readCdpTargets: async () => [{ type: 'page', url: 'file:///windows/main/index.html' }]
}))

afterEach(() => {
  evaluateCdpExpressionMock.mockReset()
  execFileSyncMock.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function mockMainInspector(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      json: async () => [{ type: 'node', webSocketDebuggerUrl: 'ws://127.0.0.1:9229/main-process' }],
      ok: true,
      status: 200
    })
  )
  evaluateCdpExpressionMock.mockResolvedValue(0)
}

describe('owned application debug bridge', () => {
  function setupWindows(inspectorPid = 42_001): AppRecord {
    const electronPid = 42_001
    const targetRoot = 'D:\\target-app'
    const executablePath = `${targetRoot}\\node_modules\\electron\\dist\\electron.exe`
    const record: AppRecord = {
      schemaVersion: 1,
      ownership: 'regression-driver',
      policy: 'ephemeral',
      mode: 'branch',
      platform: 'windows',
      profile: 'authenticated',
      runKey: 'test-run',
      targetRoot,
      command: 'pnpm.cmd',
      args: ['debug'],
      cwd: targetRoot,
      runnerPid: 42_000,
      electronPid,
      cdpPort: 9222,
      targetUrl: 'http://127.0.0.1:9222',
      logPath: 'D:\\run\\electron.log',
      startedAt: '2026-08-22T00:00:00.000Z',
      restartCount: 0
    }
    vi.spyOn(process, 'kill').mockReturnValue(true)
    mockMainInspector()
    execFileSyncMock.mockImplementation((file: string, args: string[]) => {
      const script = String(args.at(-1))
      if (script.includes('Get-NetTCPConnection'))
        return String(script.includes('-LocalPort 9229') ? inspectorPid : electronPid)
      if (script.includes('CommandLine')) return `${executablePath} ${targetRoot}`
      throw new Error(`Unexpected command: ${file} ${args.join(' ')}`)
    })

    return record
  }

  it('prepares the Windows connection through the owned inspector', async () => {
    await prepareWindowsCdpConnection(setupWindows())
    expect(evaluateCdpExpressionMock).toHaveBeenCalledWith(
      'ws://127.0.0.1:9229/main-process',
      expect.stringContaining('/windows/main/index.html')
    )
  })

  it('rejects an inspector owned by another process', async () => {
    await expect(prepareWindowsCdpConnection(setupWindows(99999))).rejects.toThrow(
      'does not own the main-process inspector'
    )
    expect(evaluateCdpExpressionMock).not.toHaveBeenCalled()
  })
})
