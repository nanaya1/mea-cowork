import { diagnosticBundleService } from '@main/services/diagnostics'
import type { diagnosticsRequestSchemas } from '@shared/ipc/schemas/diagnostics'
import type { IpcHandlersFor } from '@shared/ipc/types'

async function uploadDisabled(): Promise<never> {
  throw new Error('Diagnostic upload is disabled')
}

export const diagnosticsHandlers: IpcHandlersFor<typeof diagnosticsRequestSchemas> = {
  'diagnostics.bundle.inspect': async ({ range }) => diagnosticBundleService.inspect(range),
  'diagnostics.bundle.export': async (input, { senderId }) => diagnosticBundleService.exportBundle(input, senderId),
  'diagnostics.bundle.upload': uploadDisabled,
  'diagnostics.bundle.retry_upload': uploadDisabled,
  'diagnostics.report.refresh': uploadDisabled,
  'diagnostics.bundle.save_upload': uploadDisabled,
  'diagnostics.bundle.discard_upload': async () => ({ status: 'not_found' as const })
}
