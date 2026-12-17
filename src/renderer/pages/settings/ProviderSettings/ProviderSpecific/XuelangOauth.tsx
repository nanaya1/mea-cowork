import { RefreshCw } from 'lucide-react'
import type { FC } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { Button, Skeleton } from '@cherrystudio/ui'
import { Xuelang } from '@cherrystudio/ui/icons/providers'
import { loggerService } from '@logger'
import { useProvider } from '@renderer/hooks/useProvider'
import { ipcApi } from '@renderer/ipc'
import { oauthCardClasses } from '@renderer/pages/settings/ProviderSettings/primitives/ProviderSettingsPrimitives'
import { oauthWithXuelang, provisionOAuthApiKeys } from '@renderer/services/oauth'
import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'
import { cn } from '@renderer/utils/style'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { oauthErrorCodes } from '@shared/ipc/errors/oauth'
import type { XuelangBalance } from '@shared/ipc/schemas/xuelang'
import { XUELANG_API_HOST } from '@shared/utils/constants'
import { SystemProviderIds } from '@shared/utils/systemProviderId'

import { useProviderModelSync } from '../hooks/useProviderModelSync'

const logger = loggerService.withContext('XuelangOauth')

interface XuelangOauthProps {
  providerId: string
}

function formatCurrency(value: number | null | undefined): string {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '-'
  }

  return `$${value.toFixed(2)}`
}

const XuelangOauth: FC<XuelangOauthProps> = ({ providerId }) => {
  const { provider, updateProvider, addApiKey, deleteApiKey } = useProvider(providerId)
  const { t } = useTranslation()
  const gateway = provider?.id === SystemProviderIds.xuelang ? SystemProviderIds.xuelang : undefined
  const { syncProviderModels } = useProviderModelSync(providerId, { fillMissingOnly: true, existingModels: [] })

  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [isProvisioningKey, setIsProvisioningKey] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [isLoadingData, setIsLoadingData] = useState(false)
  const [balanceInfo, setBalanceInfo] = useState<XuelangBalance | null>(null)
  const [oauthTokenOverride, setOauthTokenOverride] = useState<boolean | null>(null)
  // `oauth.has_token` returns only a boolean — the access/refresh tokens stay in
  // the main process and never reach the renderer (null = status not loaded yet).
  const [remoteHasOAuthToken, setRemoteHasOAuthToken] = useState<boolean | null>(null)
  const signInRequestIdRef = useRef<string | null>(null)
  const loginControllerRef = useRef<AbortController | null>(null)
  const [waitHintVisible, setWaitHintVisible] = useState(false)

  useEffect(() => {
    if (gateway !== SystemProviderIds.xuelang) return
    return () => {
      signInRequestIdRef.current = null
      loginControllerRef.current = null
    }
  }, [gateway])

  useEffect(() => {
    if (!isLoggingIn || gateway !== SystemProviderIds.xuelang) return
    const timer = setTimeout(() => setWaitHintVisible(true), 60_000)
    return () => clearTimeout(timer)
  }, [gateway, isLoggingIn])

  const refreshHasToken = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (!gateway) return
      try {
        // 原查询完成直接更新；现拒绝失效尝试的迟到结果。
        // setRemoteHasOAuthToken(await ipcApi.request('oauth.has_token', { providerId: gateway }))
        const hasToken = await ipcApi.request('oauth.has_token', { providerId: gateway })
        if (isCurrent()) setRemoteHasOAuthToken(hasToken)
      } catch (error) {
        logger.warn('Failed to check gateway OAuth token status:', error as Error)
        if (isCurrent()) setRemoteHasOAuthToken(false)
      }
    },
    [gateway]
  )

  useEffect(() => {
    void refreshHasToken()
  }, [refreshHasToken])

  const hasOAuthKey = provider?.apiKeys?.some((key) => key.label === 'OAuth' && key.isEnabled) ?? false
  const hasOAuthToken = oauthTokenOverride ?? remoteHasOAuthToken ?? false
  const isOAuthLoggedIn = hasOAuthKey && hasOAuthToken

  const fetchData = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (!gateway || !isCurrent()) return
      setIsLoadingData(true)
      try {
        const balance = await ipcApi.request('xuelang.get_balance', { apiHost: XUELANG_API_HOST, providerId: gateway })
        /* 原余额请求无条件更新状态；现只允许当前尝试更新（含失败与结束状态）。
        setBalanceInfo(balance)
        // catch: setBalanceInfo(null); finally: setIsLoadingData(false)
        */
        if (isCurrent()) setBalanceInfo(balance)
      } catch (error) {
        logger.warn('Failed to fetch balance:', error as Error)
        if (isCurrent()) setBalanceInfo(null)
      } finally {
        if (isCurrent()) setIsLoadingData(false)
      }
    },
    [gateway]
  )

  useEffect(() => {
    if (isOAuthLoggedIn) {
      void fetchData()
    } else {
      setBalanceInfo(null)
    }
  }, [fetchData, isOAuthLoggedIn])

  useEffect(() => {
    if (oauthTokenOverride !== null && remoteHasOAuthToken !== null && remoteHasOAuthToken === oauthTokenOverride) {
      setOauthTokenOverride(null)
    }
  }, [oauthTokenOverride, remoteHasOAuthToken])

  const showOAuthError = useCallback(
    (error: unknown) => {
      const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
      // 原超时也回退为通用认证失败；现复用已有登录超时提示，不改变超时机制。
      // const errorKey = code ? `settings.provider.oauth.error_codes.${code}` : 'settings.provider.oauth.error'
      const errorKey =
        error instanceof Error && error.message === 'OAuth flow timed out'
          ? 'settings.provider.org_service.login_timeout'
          : code
            ? `settings.provider.oauth.error_codes.${code}`
            : 'settings.provider.oauth.error'
      toast.error(t(errorKey, { defaultValue: t('settings.provider.oauth.error') }))
    },
    [t]
  )

  const saveOAuthKeys = useCallback(
    async (apiKeys: string, isCurrent: () => boolean = () => true) => {
      if (!isCurrent()) return
      const keys = apiKeys
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean)
      // MEA:xuelang-oauth-lifecycle 已提交写入不回滚，失效后不再发起下一次写入。
      for (const key of keys) {
        if (!isCurrent()) return
        await addApiKey(key, 'OAuth')
        if (!isCurrent()) return
      }
      if (!isCurrent()) return
      await updateProvider({ isEnabled: true })
      if (!isCurrent()) return
      await fetchData(isCurrent)
      if (!isCurrent()) return
      setOauthTokenOverride(true)
      void refreshHasToken(isCurrent)
      toast.success(t('auth.get_key_success'))
      // MEA:xuelang-oauth-model-sync 凭据落库后补齐账号可用模型，失败不回滚登录。
      try {
        await syncProviderModels(undefined, isCurrent)
      } catch (error) {
        logger.warn('Failed to sync Xuelang models after OAuth login:', error as Error)
        if (isCurrent()) toast.warning(t('settings.models.manage.sync_pull_failed'))
      }
    },
    [addApiKey, fetchData, refreshHasToken, syncProviderModels, t, updateProvider]
  )

  const handleProvisionApiKey = useCallback(async () => {
    if (!gateway) return
    setIsProvisioningKey(true)
    try {
      await saveOAuthKeys(await provisionOAuthApiKeys(gateway))
    } catch (error) {
      logger.error('Failed to provision OAuth API keys:', error as Error)
      showOAuthError(error)
    } finally {
      setIsProvisioningKey(false)
    }
  }, [gateway, saveOAuthKeys, showOAuthError])

  const handleOAuthLogin = useCallback(async () => {
    if (!gateway || signInRequestIdRef.current) return

    const requestId = crypto.randomUUID()
    signInRequestIdRef.current = requestId
    setIsLoggingIn(true)
    setWaitHintVisible(false)
    const controller = new AbortController()
    const deadline = Date.now() + 600_000
    loginControllerRef.current = controller
    const isCurrent = () =>
      signInRequestIdRef.current === requestId && !controller.signal.aborted && Date.now() < deadline
    try {
      await oauthWithXuelang((keys) => saveOAuthKeys(keys, isCurrent), {
        oauthServer: XUELANG_API_HOST,
        providerId: gateway,
        signal: controller.signal,
        requestId
      })
    } catch (error) {
      if (
        (error instanceof IpcError || error instanceof Error) &&
        'code' in error &&
        error.code === oauthErrorCodes.SIGN_IN_CANCELLED
      )
        return
      if (signInRequestIdRef.current !== requestId) return
      logger.error('OAuth error:', error as Error)
      showOAuthError(error)
    } finally {
      if (signInRequestIdRef.current === requestId) {
        signInRequestIdRef.current = null
        loginControllerRef.current = null
        setWaitHintVisible(false)
        setIsLoggingIn(false)
      }
    }
  }, [gateway, saveOAuthKeys, showOAuthError])

  const handleCancelLogin = useCallback(() => {
    const requestId = signInRequestIdRef.current
    if (!requestId) return

    loginControllerRef.current?.abort()
    signInRequestIdRef.current = null
    setIsLoggingIn(false)
    setWaitHintVisible(false)
  }, [])
  const handleLogout = useCallback(async () => {
    if (!gateway) return
    const confirmed = await popup.confirm({
      title: t('settings.provider.oauth.logout'),
      content: t('settings.provider.oauth.logout_confirm'),
      centered: true
    })
    if (!confirmed) return

    setIsLoggingOut(true)

    try {
      await ipcApi.request('xuelang.logout', { apiHost: XUELANG_API_HOST, providerId: gateway })
      setOauthTokenOverride(false)
      setBalanceInfo(null)

      void refreshHasToken()

      const oauthKeys = provider?.apiKeys.filter((key) => key.label === 'OAuth') ?? []
      const deleteResults = await Promise.allSettled(oauthKeys.map((key) => deleteApiKey(key.id)))
      const rejectedDeletes = deleteResults.filter((result) => result.status === 'rejected')
      if (rejectedDeletes.length > 0) {
        logger.warn(`Failed to delete ${rejectedDeletes.length} Xuelang OAuth key(s) after logout`)
        toast.warning(t('settings.provider.oauth.logout_warning'))
        return
      }

      toast.success(t('settings.provider.oauth.logout_success'))
    } catch (error) {
      logger.error('Logout error:', error as Error)
      toast.warning(t('settings.provider.oauth.logout_warning'))
    } finally {
      setIsLoggingOut(false)
    }
  }, [deleteApiKey, gateway, provider?.apiKeys, refreshHasToken, t])

  if (!provider || !gateway) {
    return null
  }

  if (remoteHasOAuthToken === null && hasOAuthKey) {
    return (
      <div className={oauthCardClasses.container}>
        <div className={oauthCardClasses.shell}>
          <Skeleton className="h-5 w-55" />
          <Skeleton className="mt-2 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-[82%]" />
        </div>
      </div>
    )
  }

  if (!isOAuthLoggedIn) {
    const statusText = hasOAuthKey
      ? t('settings.provider.oauth.session_expired')
      : t(`settings.provider.oauth.xuelang.not_logged_in`)
    const actionText = hasOAuthToken
      ? t('settings.provider.oauth.provision_key')
      : t(`settings.provider.oauth.xuelang.login_button`)

    return (
      <div className={oauthCardClasses.container}>
        <div className={oauthCardClasses.shell}>
          <div className={oauthCardClasses.loggedInRow}>
            <div className={oauthCardClasses.profileMeta}>
              <Xuelang.Avatar shape="circle" size={40} />
              <div className={oauthCardClasses.nameBlock}>
                <div className={oauthCardClasses.loggedInName}>{statusText}</div>
                <div className={cn(oauthCardClasses.loggedInEmail, 'text-muted-foreground')}>
                  {waitHintVisible
                    ? t('settings.provider.org_service.login_wait_hint')
                    : t(`settings.provider.oauth.xuelang.tagline`)}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="emphasis"
                onClick={hasOAuthToken ? handleProvisionApiKey : handleOAuthLogin}
                disabled={isLoggingIn || isProvisioningKey}>
                {isLoggingIn || isProvisioningKey ? <RefreshCw className="size-4 animate-spin" aria-hidden /> : null}
                {actionText}
              </Button>
              {isLoggingIn ? (
                <Button variant="outline" onClick={handleCancelLogin}>
                  {t('common.cancel')}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    )
  }

  const profileName =
    balanceInfo?.profile?.displayName || balanceInfo?.profile?.username || balanceInfo?.profile?.email || provider.name
  const profileEmail = balanceInfo?.profile?.email || t(`settings.provider.oauth.xuelang.logged_in`)
  const profileGroup =
    balanceInfo?.profile?.group && balanceInfo.profile.group !== 'default' ? balanceInfo.profile.group : null

  return (
    <div className={oauthCardClasses.container}>
      <div className={cn(oauthCardClasses.shellLoggedIn, 'text-muted-foreground')}>
        <div className={oauthCardClasses.loggedInRow}>
          <div className={oauthCardClasses.profileMeta}>
            <Xuelang.Avatar shape="circle" size={40} />
            <div className={oauthCardClasses.nameBlock}>
              <div className={oauthCardClasses.nameRow}>
                <div className={cn(oauthCardClasses.loggedInName, 'text-foreground')}>{profileName}</div>
                {profileGroup ? <span className={oauthCardClasses.badge}>{profileGroup}</span> : null}
              </div>
              <div className={cn(oauthCardClasses.loggedInEmail, 'text-muted-foreground')}>{profileEmail}</div>
            </div>
          </div>
          <div className={cn(oauthCardClasses.loggedInActions, 'gap-1.5')}>
            <div className={cn(oauthCardClasses.inlineBalanceBlock, 'mr-1 flex items-baseline gap-1.5 text-left')}>
              <p className={cn(oauthCardClasses.inlineBalanceLabel, 'text-muted-foreground')}>
                {t('settings.provider.oauth.balance')}
              </p>
              <div className={cn(oauthCardClasses.inlineBalanceValue, 'text-foreground')}>
                {isLoadingData && !balanceInfo ? (
                  <Skeleton className={`${oauthCardClasses.balanceValueSkeleton} h-5`} />
                ) : (
                  formatCurrency(balanceInfo?.balance)
                )}
              </div>
            </div>
            <Button
              className={cn(oauthCardClasses.logoutCompact, 'h-7 px-2 py-0 text-muted-foreground')}
              disabled={isLoggingOut}
              onClick={handleLogout}
              variant="ghost">
              {t('settings.provider.oauth.logout')}
            </Button>
          </div>
        </div>
        <p className={cn(oauthCardClasses.serviceAttribution, 'text-muted-foreground')}>
          <Trans
            i18nKey={`settings.provider.oauth.xuelang.service_attribution`}
            components={{
              link: (
                <a
                  key="gateway-service-link"
                  className={cn(oauthCardClasses.serviceLink, 'text-muted-foreground')}
                  href={XUELANG_API_HOST}
                  rel="noreferrer"
                  target="_blank"
                />
              )
            }}
          />
        </p>
      </div>
    </div>
  )
}

export default XuelangOauth
