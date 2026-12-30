import { describe, expect, it, vi } from 'vitest'

import type { McpServer } from '@shared/data/types/mcpServer'

import { ensureServerTrusted } from '../trust'

const server = (overrides: Partial<McpServer> = {}): McpServer => ({
  id: '6559f6b3-0f0e-4dc7-aab8-8f0906a9eaa3',
  name: 'Engineer connector',
  type: 'stdio',
  command: 'npx',
  args: [],
  isActive: false,
  isTrusted: false,
  tags: ['engineer'],
  installSource: 'manual',
  ...overrides
})

describe('ensureServerTrusted', () => {
  it('requires confirmation for Engineer-managed connectors', async () => {
    const update = vi.fn()
    const result = await ensureServerTrusted(server(), async () => true, update)

    expect(result?.isTrusted).toBe(true)
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ isTrusted: true, trustedAt: expect.any(Number) }))
  })

  it('returns ordinary manual connectors without a trust prompt', async () => {
    const update = vi.fn()
    const requestConfirm = vi.fn()
    const result = await ensureServerTrusted(server({ tags: [] }), requestConfirm, update)

    expect(result?.isTrusted).toBe(false)
    expect(requestConfirm).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})
