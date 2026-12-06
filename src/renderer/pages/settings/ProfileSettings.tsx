import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button, Input } from '@cherrystudio/ui'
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
            <div className="min-w-0 break-words text-center">
              {draft === undefined ? (
                <>
                  <div className="font-semibold text-lg">{account.displayName}</div>
                  {account.username !== account.displayName && (
                    <div className="text-muted-foreground text-sm">{account.username}</div>
                  )}
                  <Button variant="ghost" onClick={() => setDraft(account.displayName)}>
                    {t('settings.profile.edit_display_name')}
                  </Button>
                </>
              ) : (
                <form
                  className="mx-auto flex max-w-xs flex-col gap-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (canSave) void save()
                  }}>
                  <Input
                    aria-label={t('settings.profile.edit_display_name')}
                    value={draft}
                    maxLength={100}
                    onChange={(event) => setDraft(event.target.value)}
                    disabled={requestPending || waiting}
                  />
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button type="submit" disabled={!canSave}>
                      {t('common.save')}
                    </Button>
                    {result === 'authorization_required' && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={requestPending}
                        onClick={() => void authorize()}>
                        {t('settings.profile.authorize_display_name')}
                      </Button>
                    )}
                    <Button type="button" variant="ghost" disabled={requestPending} onClick={() => void cancel()}>
                      {t('common.cancel')}
                    </Button>
                  </div>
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
          ) : status?.signedIn === false ? (
            <div className="text-center text-muted-foreground text-sm">{t('workspace.localUser')}</div>
          ) : null}
          <SidebarAccountMenu profile />
        </div>
      </div>
    </SettingsContentColumn>
  )
}
