import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'

let signingOut = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setSigningOut(value: boolean) {
  signingOut = value
  listeners.forEach((listener) => listener())
}

export function usePersonalSignOut() {
  const { t } = useTranslation()
  const pending = useSyncExternalStore(subscribe, () => signingOut)

  async function signOut(onStart?: () => void) {
    if (signingOut) return undefined
    setSigningOut(true)
    const progress = toast.loading({ title: t('settings.provider.org_service.logout_pending') })
    try {
      onStart?.()
      const result = await ipcApi.request('enterprise.personal.change_account', {
        credentials: null,
        confirmation: {
          title: t('settings.provider.org_service.logout'),
          message: t('settings.provider.org_service.logout_local_space'),
          cancel: t('common.cancel'),
          proceed: t('settings.provider.org_service.logout')
        }
      })
      if (result === 'busy') toast.info(t('settings.provider.org_service.logout_busy'))
      if (result === 'stop_failed') toast.error(t('settings.provider.org_service.logout_stop_failed'))
      return result
    } catch {
      toast.error(t('settings.provider.org_service.logout_failed'))
      return undefined
    } finally {
      toast.closeToast(progress)
      setSigningOut(false)
    }
  }

  return { pending, signOut }
}
