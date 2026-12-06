import type * as ChildProcesses from 'node:child_process'
import { EventEmitter } from 'node:events'
import { promisify } from 'node:util'

import { expect, it, vi } from 'vitest'

import type * as ProcessRunner from '@main/utils/processRunner'

const { launch, scanProcesses, terminateProcessTree } = vi.hoisted(() => ({
  launch: vi.fn(),
  scanProcesses: vi.fn(() => new Promise<never>(() => {})),
  terminateProcessTree: vi.fn(async () => {})
}))

vi.mock('node:child_process', async (importOriginal) => {
  const original = await importOriginal<typeof ChildProcesses>()
  return { ...original, exec: Object.assign(launch, { [promisify.custom]: scanProcesses }) }
})

vi.mock('fs-extra', () => ({ pathExists: async () => true }))

vi.mock('@main/utils/processRunner', async (importOriginal) => ({
  ...(await importOriginal<typeof ProcessRunner>()),
  terminateProcessTree
}))

import { OvmsManager } from '../OvmsManager'

it('completes data-space teardown when OVMS was never started, even if a system process scan would hang', async () => {
  const manager = new OvmsManager()
  await manager._doInit()
  await manager._doStop()
  expect(manager.state).toBe('stopped')
  await manager._doDestroy()
}, 1000)

it('waits for the launched OVMS process to exit before completing teardown', async () => {
  const manager = new OvmsManager()
  const launcher = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null, pid: 42 })
  launch.mockReturnValue(launcher)
  await manager._doInit()
  await expect(manager.runOvms()).resolves.toEqual({ success: true })

  const stop = manager._doStop()
  await Promise.resolve()
  expect(manager.state).toBe('stopping')
  launcher.emit('exit')
  await stop
  expect(manager.state).toBe('stopped')
  await manager._doDestroy()
})
