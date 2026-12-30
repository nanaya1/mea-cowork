import { describe, expect, it, vi } from 'vitest'

import { connectEngineerConnector } from './engineerConnectorConnection'

const server = { id: 'one' } as any
const deps = () => ({
  ensureTrusted: vi.fn(async (s) => s),
  update: vi.fn(async () => {}),
  getVersion: vi.fn(async () => {}),
  refreshTools: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  refetch: vi.fn(async () => {})
})

describe('connectEngineerConnector', () => {
  it('connects successfully', async () => {
    const d = deps()
    await connectEngineerConnector(server, d)
    expect(d.update).toHaveBeenCalledWith(true)
    expect(d.getVersion).toHaveBeenCalled()
    expect(d.refreshTools).toHaveBeenCalled()
  })
  it('stops on authorization cancellation', async () => {
    const d = deps()
    d.ensureTrusted.mockResolvedValue(null)
    await expect(connectEngineerConnector(server, d)).rejects.toThrow('authorization cancelled')
    expect(d.update).not.toHaveBeenCalled()
  })
  it('rolls back after connection failure', async () => {
    const d = deps()
    d.getVersion.mockRejectedValue(new Error('failed'))
    await expect(connectEngineerConnector(server, d)).rejects.toThrow('failed')
    expect(d.update).toHaveBeenNthCalledWith(2, false)
    expect(d.stop).toHaveBeenCalled()
  })
  it('can retry after failure', async () => {
    const d = deps()
    d.getVersion.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce(undefined)
    await expect(connectEngineerConnector(server, d)).rejects.toThrow()
    await connectEngineerConnector(server, d)
    expect(d.update).toHaveBeenLastCalledWith(true)
  })
  it('supports sequential connectors', async () => {
    const d = deps()
    await connectEngineerConnector(server, d)
    await connectEngineerConnector({ id: 'two' } as any, d)
    expect(d.update).toHaveBeenCalledTimes(2)
  })
})
