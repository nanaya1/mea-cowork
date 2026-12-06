import { ArrowRight, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button } from '@cherrystudio/ui'
import AppLogo from '@renderer/assets/images/logo.png'
import LoginHero from '@renderer/assets/images/personal-login-hero.webp'
import { ipcApi } from '@renderer/ipc'
import { isMac } from '@renderer/utils/platform'

interface Attempt {
  attemptId: string
  authorizationUrl: string
}

export function PersonalOAuthLogin({ expired = false }: { expired?: boolean }) {
  const { t } = useTranslation()
  const [attempt, setAttempt] = useState<Attempt>()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<'login' | 'copy'>()
  const [migrationError, setMigrationError] = useState(false)
  const [copied, setCopied] = useState(false)
  const { data: status, mutate: updateStatus } = useSWR(
    'enterprise.personal.oauth_status',
    () => ipcApi.request('enterprise.personal.oauth_status'),
    {
      refreshInterval: (latest) => ((latest ? latest.phase !== 'idle' : Boolean(attempt)) ? 550 : 0),
      shouldRetryOnError: false
    }
  )
  const waiting = status ? status.phase !== 'idle' : Boolean(attempt)
  const activating = status?.phase === 'activating'

  const start = async () => {
    setBusy(true)
    setCopied(false)
    setActionError(undefined)
    try {
      const next = await ipcApi.request('enterprise.personal.oauth_start')
      if (next) {
        setAttempt(next)
        void updateStatus({ attemptId: next.attemptId, phase: 'waiting', error: null, migration: null })
      }
    } catch {
      setActionError('login')
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    if (!attempt) return
    setBusy(true)
    try {
      if (await ipcApi.request('enterprise.personal.oauth_cancel', { attemptId: attempt.attemptId })) {
        setAttempt(undefined)
        void updateStatus({ attemptId: null, phase: 'idle', error: null, migration: null }, { revalidate: false })
      }
    } catch {
      setActionError('login')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!attempt) return
    setActionError(undefined)
    try {
      await navigator.clipboard.writeText(attempt.authorizationUrl)
      setCopied(true)
    } catch {
      setActionError('copy')
    }
  }

  const chooseMigration = async (migrate: boolean) => {
    if (!status?.attemptId) return
    setBusy(true)
    setMigrationError(false)
    try {
      await ipcApi.request('enterprise.personal.legacy_import', { attemptId: status.attemptId, migrate })
      await updateStatus()
    } catch {
      setMigrationError(true)
    } finally {
      setBusy(false)
    }
  }

  const migration = status?.migration
  if (migration) {
    const migrating = migration.phase === 'migrating'
    return (
      <section
        aria-labelledby="personal-migration-title"
        className="nodrag mx-auto my-auto w-[calc(100%-3rem)] max-w-[420px] text-center">
        <img src={AppLogo} alt="MEA Cowork" className="mx-auto size-16 rounded-xl" />
        <h1 id="personal-migration-title" className="mt-5 font-semibold text-2xl">
          {t(migrating ? 'onboarding.personal.migration.progress' : 'onboarding.personal.migration.title')}
        </h1>
        <p role="status" className="mt-2 text-muted-foreground text-sm">
          {t(migrating ? 'onboarding.personal.migration.progress_hint' : 'onboarding.personal.migration.description')}
        </p>
        {migrating ? (
          <LoaderCircle aria-hidden className="mx-auto mt-7 size-5 motion-safe:animate-spin" />
        ) : (
          <>
            <dl className="mt-6 divide-y divide-border rounded-xl border border-border bg-muted/35 px-4 text-sm">
              <div className="flex justify-between gap-4 py-3 text-left">
                <dt className="shrink-0 text-muted-foreground">{t('onboarding.personal.migration.source')}</dt>
                <dd className="text-right">{t('onboarding.personal.migration.source_value')}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3 text-left">
                <dt className="shrink-0 text-muted-foreground">{t('onboarding.personal.migration.destination')}</dt>
                <dd className="min-w-0 break-words text-right">
                  {t('onboarding.personal.migration.destination_value', { username: migration.username })}
                </dd>
              </div>
            </dl>
            {(migration.phase === 'failed' || migrationError) && (
              <p role="alert" className="mt-4 text-error-subtle-foreground text-sm">
                {t('onboarding.personal.migration.failed')}
              </p>
            )}
            <div className="mt-7 flex flex-col gap-2.5">
              <Button className="h-11 rounded-xl" disabled={busy} onClick={() => void chooseMigration(true)}>
                {t(
                  migration.phase === 'failed'
                    ? 'onboarding.personal.migration.retry'
                    : 'onboarding.personal.migration.start'
                )}
              </Button>
              <Button
                variant="outline"
                className="h-11 rounded-xl"
                disabled={busy}
                onClick={() => void chooseMigration(false)}>
                {t('onboarding.personal.migration.skip')}
              </Button>
            </div>
          </>
        )}
      </section>
    )
  }

  const errorKey =
    actionError === 'copy'
      ? 'common.copy_failed'
      : actionError === 'login' || status?.error === 'failed'
        ? 'settings.provider.org_service.login_failed'
        : status?.error === 'denied'
          ? 'settings.provider.org_service.login_denied'
          : status?.error === 'timeout'
            ? 'settings.provider.org_service.login_timeout'
            : expired && !waiting
              ? 'onboarding.personal.login_expired'
              : undefined

  return (
    <>
      <header
        className={`absolute top-4 flex items-center gap-2.5 font-bold text-xl ${isMac ? 'left-24' : 'left-[clamp(1.25rem,2.75vw,2.25rem)]'}`}>
        <img src={AppLogo} alt="" className="size-9 rounded-lg" />
        <span>MEA Cowork</span>
      </header>
      <div className="mx-auto grid w-full max-w-[90rem] items-center gap-5 px-6 py-4 sm:grid-cols-[minmax(0,36fr)_minmax(0,64fr)] sm:gap-0 sm:py-0 sm:pr-[2.5vw] sm:pl-[9vw]">
        <section className="nodrag flex min-w-0 flex-col items-start" aria-labelledby="personal-login-title">
          <h1
            id="personal-login-title"
            className="font-bold text-[clamp(2.25rem,5.2vw,4.5rem)] leading-[1.18] tracking-tight">
            {t('onboarding.personal.greeting')}
            <br />
            {t('onboarding.personal.introduction')}
          </h1>
          <p className="mt-4 text-[clamp(1rem,2vw,1.625rem)] text-muted-foreground">
            {t('onboarding.personal.tagline')}
          </p>
          <div className="mt-7 flex w-full flex-col items-start gap-4 lg:mt-11">
            <Button
              variant={waiting ? 'secondary' : 'default'}
              className={`h-auto min-h-13 whitespace-normal rounded-full py-3 text-lg focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring sm:min-h-[clamp(48px,7.5vh,60px)] ${waiting ? 'w-fit max-w-full bg-muted px-4 text-muted-foreground disabled:opacity-100' : 'w-full max-w-[292px] justify-between px-6 sm:max-w-[clamp(208px,23vw,292px)] sm:px-8 sm:text-2xl'}`}
              onClick={() => void start()}
              disabled={Boolean(waiting)}
              loading={busy}>
              {waiting && !busy && <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />}
              {t(
                activating
                  ? 'onboarding.personal.migration.continuing'
                  : waiting
                    ? 'onboarding.personal.waiting'
                    : 'settings.provider.org_service.login'
              )}
              {!waiting && !busy && <ArrowRight aria-hidden className="size-6" />}
            </Button>
            {waiting && !activating && (
              <section aria-labelledby="personal-oauth-browser-help" className="flex flex-col items-start gap-3">
                <h2 id="personal-oauth-browser-help" className="font-medium text-sm">
                  {t('onboarding.personal.browser_help')}
                </h2>
                <p className="max-w-96 text-muted-foreground text-sm leading-relaxed">
                  {t('settings.provider.org_service.login_browser_hint')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    className="rounded-full"
                    disabled={busy || activating}
                    onClick={() => void copy()}>
                    {t(copied ? 'common.copied' : 'onboarding.personal.copy_link')}
                  </Button>
                  <Button
                    variant="secondary"
                    className="rounded-full"
                    disabled={busy || activating}
                    onClick={() => void start()}>
                    {t('onboarding.personal.restart')}
                  </Button>
                  <Button
                    variant="secondary"
                    className="rounded-full"
                    disabled={busy || activating}
                    onClick={() => void cancel()}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </section>
            )}
            {errorKey && (
              <p role="alert" className="text-error-subtle-foreground text-sm">
                {t(errorKey)}
              </p>
            )}
          </div>
        </section>
        <img
          src={LoginHero}
          alt=""
          draggable={false}
          width={738}
          height={692}
          className="pointer-events-none mx-auto w-full max-w-[46.125rem] select-none object-contain sm:max-h-[calc(100dvh-7rem)] dark:brightness-90"
        />
      </div>
    </>
  )
}
