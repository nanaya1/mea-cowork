import { beforeEach, describe, expect, it, vi } from 'vitest'

const serviceMocks = vi.hoisted(() => ({
  exportBundle: vi.fn(),
  inspect: vi.fn()
}))

vi.mock('@main/services/diagnostics', () => ({
  diagnosticBundleService: serviceMocks
}))

import { diagnosticsHandlers } from '../diagnostics'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('diagnosticsHandlers', () => {
  it('delegates inspection to the diagnostic bundle service', async () => {
    const expected = {
      hasWarnings: false,
      sourceLimitBytes: 1,
      sources: {
        chatRecords: { available: false, estimatedBytes: 0, messageCount: 0 },
        crashDumps: { fileCount: 0 },
        logs: { available: false, estimatedBytes: 0, fileCount: 0 },
        traces: { available: false, estimatedBytes: 0, fileCount: 0 }
      }
    }
    serviceMocks.inspect.mockResolvedValue(expected)

    await expect(
      diagnosticsHandlers['diagnostics.bundle.inspect']({ range: '3d' }, { senderId: 'main' })
    ).resolves.toEqual(expected)
    expect(serviceMocks.inspect).toHaveBeenCalledWith('3d')
  })

  it('passes the trusted caller window id to export', async () => {
    const input = { includeChatRecords: false, includeLogs: true, includeTraces: false, range: '24h' as const }
    serviceMocks.exportBundle.mockResolvedValue({ status: 'canceled' })

    await expect(diagnosticsHandlers['diagnostics.bundle.export'](input, { senderId: 'main-window' })).resolves.toEqual(
      { status: 'canceled' }
    )
    expect(serviceMocks.exportBundle).toHaveBeenCalledWith(input, 'main-window')
  })

  it('keeps old submission calls offline without creating a local archive', async () => {
    const ctx = { senderId: 'main-window' }
    const input = { bundleId: '123e4567-e89b-42d3-a456-426614174000' }
    await expect(
      diagnosticsHandlers['diagnostics.bundle.upload'](
        { description: 'test', includeLogs: true, includeChatRecords: false, includeTraces: false, range: '24h' },
        ctx
      )
    ).rejects.toThrow('Diagnostic upload is disabled')
    await expect(diagnosticsHandlers['diagnostics.report.refresh']({ reportId: 'old' }, ctx)).rejects.toThrow(
      'Diagnostic upload is disabled'
    )
    for (const key of ['diagnostics.bundle.retry_upload', 'diagnostics.bundle.save_upload'] as const) {
      await expect(diagnosticsHandlers[key](input, ctx)).rejects.toThrow('Diagnostic upload is disabled')
    }
    expect(await diagnosticsHandlers['diagnostics.bundle.discard_upload'](input, ctx)).toEqual({ status: 'not_found' })
    expect(serviceMocks.exportBundle).not.toHaveBeenCalled()
  })
})
