import { Check, Pencil, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button, Input, Tooltip } from '@cherrystudio/ui'
import { SidebarAccountMenu } from '@renderer/components/app/SidebarAccountMenu'
import { SettingsContentColumn } from '@renderer/components/SettingsPrimitives'
import { UserProfileEditor } from '@renderer/components/UserProfileEditor'
import { usePersonalAccountDetails } from '@renderer/hooks/usePersonalAccountDetails'
import { ipcApi } from '@renderer/ipc'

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
      <div className="space-y-6">
        <div id="setting-profile-profile">
          <UserProfileEditor showNameEditor={status?.signedIn === false} />
          {status?.signedIn && account ? (
            <dl className="mx-auto my-4 grid max-w-sm grid-cols-[minmax(0,1fr)_minmax(0,2fr)] divide-y divide-border-subtle text-sm">
              <div className="col-span-full grid grid-cols-subgrid items-start gap-x-3 py-3">
                <dt
                  className="flex min-h-8 items-center break-words font-medium text-muted-foreground"
                  id="personal-display-name-label">
                  {t('settings.profile.display_name')}
                </dt>
                <dd className="min-w-0">
                  {draft === undefined ? (
                    <div className="flex min-h-8 items-center justify-between gap-2">
                      {account.displayName ? (
                        <span className="min-w-0 break-words">{account.displayName}</span>
                      ) : (
                        <span className="text-muted-foreground">{t('settings.profile.display_name_unset')}</span>
                      )}
                      <Tooltip content={t('settings.profile.edit_display_name')}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('settings.profile.edit_display_name')}
                          onClick={() => setDraft(account.displayName ?? '')}>
                          <Pencil aria-hidden />
                        </Button>
                      </Tooltip>
                    </div>
                  ) : (
                    <form
                      className="space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault()
                        if (canSave) void save()
                      }}>
                      <div className="flex items-center gap-1">
                        <Input
                          autoFocus
                          aria-labelledby="personal-display-name-label"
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
                        <Button
                          type="button"
                          variant="outline"
                          disabled={requestPending}
                          onClick={() => void authorize()}>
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
                              void navigator.clipboard
                                .writeText(attempt.authorizationUrl)
                                .catch(() => setResult('failed'))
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
                </dd>
              </div>
              <div className="col-span-full grid min-h-8 grid-cols-subgrid items-center gap-x-3 py-3">
                <dt className="break-words font-medium text-muted-foreground">{t('settings.profile.phone')}</dt>
                <dd className="min-w-0 break-words">{phone ?? '—'}</dd>
              </div>
            </dl>
          ) : status?.signedIn === false ? (
            <div className="text-center text-muted-foreground text-sm">{t('workspace.localUser')}</div>
          ) : null}
          <SidebarAccountMenu profile />
        </div>
      </div>
    </SettingsContentColumn>
  )
}
