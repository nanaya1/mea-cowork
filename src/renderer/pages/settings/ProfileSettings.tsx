import { ArrowUpRight, Check, Pencil, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button, Input, Tooltip } from '@cherrystudio/ui'
import { SidebarAccountMenu } from '@renderer/components/app/SidebarAccountMenu'
import { SettingGroup, SettingsContentColumn } from '@renderer/components/SettingsPrimitives'
import { UserProfileEditor } from '@renderer/components/UserProfileEditor'
import { usePersonalAccountDetails } from '@renderer/hooks/usePersonalAccountDetails'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'

export function ProfileSettings() {
  const { t } = useTranslation()
  const { data: status } = useSWR('enterprise.personal.status', () => ipcApi.request('enterprise.personal.status'), {
    shouldRetryOnError: false
  })
  const { data: account, mutate: updateAccount } = usePersonalAccountDetails()
  const { data: phone } = useSWR(
    status?.signedIn && account ? ['enterprise.personal.phone', account.username] : null,
    () => ipcApi.request('enterprise.personal.phone'),
    { shouldRetryOnError: false }
  )
  const [openingCenter, setOpeningCenter] = useState(false)
  const [draft, setDraft] = useState<string>()
  const [requestPending, setRequestPending] = useState(false)
  const [result, setResult] = useState<'authorization_required' | 'unsupported' | 'failed'>()
  const [attempt, setAttempt] = useState<{ attemptId: string; authorizationUrl: string }>()
  const { data: authorization } = useSWR(
    attempt ? ['enterprise.personal.oauth_status', attempt.attemptId] : null,
    () => ipcApi.request('enterprise.personal.oauth_status'),
    {
      refreshInterval: (latest) => (!latest || latest.attemptId === attempt?.attemptId ? 550 : 0),
      shouldRetryOnError: false
    }
  )
  const waiting = Boolean(attempt && (!authorization || authorization.attemptId === attempt.attemptId))
  const showName = draft?.trim() ?? ''
  const canSave = Boolean(showName && !requestPending && !waiting && result !== 'unsupported')

  const save = async () => {
    setRequestPending(true)
    setResult(undefined)
    setAttempt(undefined)
    try {
      const response = await ipcApi.request('enterprise.personal.update_display_name', { showName })
      if (response.status === 'updated') {
        await updateAccount(response.account, { revalidate: false })
        setDraft(undefined)
      } else {
        setResult(response.status)
      }
    } catch {
      setResult('failed')
    } finally {
      setRequestPending(false)
    }
  }

  const authorize = async () => {
    setRequestPending(true)
    try {
      setAttempt(await ipcApi.request('enterprise.personal.authorize_display_name'))
      setResult(undefined)
    } catch {
      setResult('failed')
    } finally {
      setRequestPending(false)
    }
  }

  const cancel = async () => {
    if (waiting && attempt) {
      try {
        if (!(await ipcApi.request('enterprise.personal.oauth_cancel', { attemptId: attempt.attemptId }))) return
      } catch {
        setResult('failed')
        return
      }
    }
    setAttempt(undefined)
    setResult(undefined)
    setDraft(undefined)
  }

  return (
    <SettingsContentColumn>
      <div id="setting-profile-profile" className="space-y-4 text-sm">
        <SettingGroup className="flex min-w-0 flex-wrap items-center gap-3">
          <UserProfileEditor showNameEditor={status?.signedIn === false} />
          {status?.signedIn === false && (
            <span className="shrink-0 text-muted-foreground">{t('workspace.localUser')}</span>
          )}
          {status?.signedIn && account && (
            <div className="min-w-0 flex-[1_1_12rem]">
              {draft === undefined ? (
                <div className="flex items-center gap-1">
                  {account.displayName ? (
                    <span className="min-w-0 break-words font-semibold">{account.displayName}</span>
                  ) : (
                    <span className="text-muted-foreground">{t('settings.profile.display_name_unset')}</span>
                  )}
                  <Tooltip content={t('settings.profile.edit_display_name')}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-6 text-muted-foreground [&_svg]:size-3.5"
                      aria-label={t('settings.profile.edit_display_name')}
                      onClick={() => setDraft(account.displayName ?? '')}>
                      <Pencil aria-hidden />
                    </Button>
                  </Tooltip>
                </div>
              ) : (
                <form
                  className="max-w-sm space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (canSave) void save()
                  }}>
                  <div className="flex items-center gap-1">
                    <Input
                      autoFocus
                      aria-label={t('settings.profile.display_name')}
                      value={draft}
                      maxLength={100}
                      className="h-8 min-w-0 flex-1"
                      onChange={(event) => setDraft(event.target.value)}
                      disabled={requestPending || waiting}
                    />
                    <Tooltip content={t('common.save')}>
                      <Button type="submit" size="icon-sm" aria-label={t('common.save')} disabled={!canSave}>
                        <Check aria-hidden />
                      </Button>
                    </Tooltip>
                    <Tooltip content={t('common.cancel')}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('common.cancel')}
                        disabled={requestPending}
                        onClick={() => void cancel()}>
                        <X aria-hidden />
                      </Button>
                    </Tooltip>
                  </div>
                  {result === 'authorization_required' && (
                    <Button type="button" variant="outline" disabled={requestPending} onClick={() => void authorize()}>
                      {t('settings.profile.authorize_display_name')}
                    </Button>
                  )}
                  {waiting && attempt && (
                    <>
                      <p role="status">{t('onboarding.personal.waiting')}</p>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          void navigator.clipboard.writeText(attempt.authorizationUrl).catch(() => setResult('failed'))
                        }}>
                        {t('onboarding.personal.copy_link')}
                      </Button>
                    </>
                  )}
                  {result === 'unsupported' && <p role="alert">{t('settings.profile.display_name_unsupported')}</p>}
                  {(result === 'failed' || (attempt && !waiting && authorization?.error)) && (
                    <p role="alert">{t('common.save_failed')}</p>
                  )}
                </form>
              )}
            </div>
          )}
          {status?.signedIn && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto shrink-0 gap-1.5 shadow-none"
              disabled={openingCenter}
              onClick={() => {
                setOpeningCenter(true)
                void ipcApi
                  .request('enterprise.personal.open_management_center')
                  .then((status) => {
                    if (status === 'reauthorize') toast.error(t('settings.profile.management_reauthorize'))
                    if (status === 'failed') toast.error(t('settings.provider.xuelang.portal_failed'))
                  })
                  .catch(() => toast.error(t('settings.provider.xuelang.portal_failed')))
                  .finally(() => setOpeningCenter(false))
              }}>
              {t('settings.profile.open_management_center')}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Button>
          )}
        </SettingGroup>
        {status?.signedIn && account && (
          <section aria-labelledby="profile-account-heading">
            <h2 id="profile-account-heading" className="mb-2 px-1 text-[13px] font-medium text-muted-foreground">
              {t('settings.provider.section.account')}
            </h2>
            <SettingGroup className="mt-0 py-3">
              <dl className="flex min-h-6 items-center justify-between gap-4">
                <dt className="shrink-0 font-medium">{t('settings.profile.phone')}</dt>
                <dd className="min-w-0 break-words text-right text-muted-foreground tabular-nums">{phone ?? '—'}</dd>
              </dl>
            </SettingGroup>
          </section>
        )}
        <SidebarAccountMenu profile />
      </div>
    </SettingsContentColumn>
  )
}
