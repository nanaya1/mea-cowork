import { useCallback } from 'react'
import type { CherryCloudAccountReceipt } from '@shared/ipc/schemas/cherryCloud'

type CherryCloudStatusLoadState = 'error' | 'loading' | 'ready'

export function useCherryAccountSession(enabled = true) {
  void enabled
  const reload = useCallback(async () => undefined, [])
  const login = useCallback(async () => undefined, [])
  const cancelLogin = useCallback(async () => undefined, [])
  const revokeSession = useCallback(async () => undefined, [])

  return {
    status: null as CherryCloudAccountReceipt['status'] | null,
    loadState: 'ready' as CherryCloudStatusLoadState,
    reload,
    login,
    cancelLogin,
    revokeSession,
    isStartingLogin: false,
    isCancellingLogin: false,
    isRevokingSession: false,
    isAuthorizing: false
  }
}
