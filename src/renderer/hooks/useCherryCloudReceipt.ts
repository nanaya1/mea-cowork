import { useCallback } from 'react'

import type { CherryCloudAccountReceipt, CherryCloudAccountRefreshResult } from '@shared/ipc/schemas/cherryCloud'

export const CHERRY_CLOUD_RECEIPT_KEY = 'cherry-cloud/account-receipt'

export function useCherryCloudReceipt(enabled = true) {
  // MEA Cowork deliberately disables Cherry official account services. Keep the
  // hook shape so upstream UI code remains loadable without issuing unsupported IPC.
  void enabled
  const applyReceipt = useCallback((_next: CherryCloudAccountReceipt) => undefined, [])
  const reload = useCallback(async () => undefined, [])
  const refresh = useCallback(
    async (_reason: 'initial' | 'focus_refresh' = 'initial'): Promise<CherryCloudAccountRefreshResult> =>
      ({}) as CherryCloudAccountRefreshResult,
    []
  )
  return {
    receipt: undefined as CherryCloudAccountReceipt | undefined,
    error: undefined,
    reload,
    refresh,
    isRefreshing: false,
    applyReceipt
  }
}
