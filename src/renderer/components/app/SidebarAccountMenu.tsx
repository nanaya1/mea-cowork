import { LogIn, LogOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button } from '@cherrystudio/ui'
import { usePersonalSignOut } from '@renderer/hooks/usePersonalSignOut'
import { useOrgAccountSession } from '@renderer/hooks/useOrgAccountSession'
import { ipcApi } from '@renderer/ipc'

import UserPopup from '../UserPopup'

export function SidebarAccountMenu({ close, profile = false }: { close?: () => void; profile?: boolean }) {
  const { t } = useTranslation()
  const { data: status } = useSWR('enterprise.personal.status', () => ipcApi.request('enterprise.personal.status'), {
    shouldRetryOnError: false
  })
  const { pending, signOut } = usePersonalSignOut()
  const { status: orgStatus, loadState: orgLoadState, login: orgLogin, logout, isLoggingIn, isLoggingOut } = useOrgAccountSession(
    status?.isolation === true
  )
  const enterpriseMode = status?.isolation === true
  const signedIn = enterpriseMode ? orgStatus?.phase === 'signed-in' : status?.signedIn === true
  const ActionIcon = signedIn ? LogOut : LogIn

  const login = () => {
    close?.()
    if (enterpriseMode) {
      void orgLogin()
    } else {
      void UserPopup.show({ loginOnly: true })
    }
  }

  if (!status) return null
  if (enterpriseMode && (orgLoadState === 'loading' || !orgStatus)) return null

  const label = t(signedIn ? 'settings.provider.org_service.logout' : 'settings.provider.org_service.login')
  const onClick = signedIn
    ? enterpriseMode
      ? () => void logout().finally(() => close?.())
      : () => void signOut(close)
    : login

  if (profile) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-10 w-full rounded-xl border-border bg-muted/50 text-sm font-medium shadow-none hover:bg-muted"
        loading={enterpriseMode ? isLoggingIn || isLoggingOut : pending}
        onClick={onClick}>
        {label}
      </Button>
    )
  }

  return (
    <Button
      type="button"
      variant="ghost"
      loading={enterpriseMode ? isLoggingIn || isLoggingOut : pending}
      size="sm"
      onClick={onClick}
      className="h-8 min-h-8 w-full justify-start gap-2 rounded-md bg-transparent px-2 py-0 text-[13px] text-foreground leading-5">
      <ActionIcon className="!text-muted-foreground size-4" aria-hidden />
      <span className="min-w-0 flex-1 text-left">{label}</span>
    </Button>
  )
}
