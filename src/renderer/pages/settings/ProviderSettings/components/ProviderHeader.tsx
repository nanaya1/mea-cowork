import { Bolt, RefreshCw } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSWRConfig } from 'swr'

import { Button, Switch, Tooltip } from '@cherrystudio/ui'
import { useProvider } from '@renderer/hooks/useProvider'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'

import { useProviderEnable } from '../hooks/providerSetting/useProviderEnable'
import { useProviderMeta } from '../hooks/providerSetting/useProviderMeta'
import { useCoworkManagedProvider } from '../hooks/useCoworkManagedProvider'
import ProviderApiOptionsDrawer from './ProviderApiOptionsDrawer'

interface ProviderHeaderProps {
  providerId: string
}

export default function ProviderHeader({ providerId }: ProviderHeaderProps) {
  const { t } = useTranslation()
  const { provider } = useProvider(providerId)
  const meta = useProviderMeta(providerId)
  const readOnly = useCoworkManagedProvider(providerId)
  const { toggleProviderEnabled } = useProviderEnable(providerId)
  const [apiOptionsOpen, setApiOptionsOpen] = useState(false)
  const [isTogglingEnabled, setIsTogglingEnabled] = useState(false)

  const { mutate } = useSWRConfig()
  const [syncing, setSyncing] = useState(false)

  // MEA:personal-profile-startup Refresh credentials and models without opening the model picker.
  const syncAccount = async () => {
    setSyncing(true)
    try {
      const count = await ipcApi.request('enterprise.personal.sync_models')
      if (count !== null) toast.success(t('common.success'))
    } catch {
      toast.error(t('settings.models.manage.sync_pull_failed'))
    } finally {
      setSyncing(false)
      void mutate('enterprise.personal.model_setup_status')
    }
  }

  const handleToggleEnabled = useCallback(
    async (enabled: boolean) => {
      if (isTogglingEnabled) {
        return
      }
      setIsTogglingEnabled(true)
      try {
        await toggleProviderEnabled(enabled)
      } catch {
        toast.error(t('settings.provider.save_failed'))
      } finally {
        setIsTogglingEnabled(false)
      }
    },
    [isTogglingEnabled, t, toggleProviderEnabled]
  )

  if (!provider) {
    return null
  }

  return (
    <>
      <div className="flex min-h-7 items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="min-w-0 self-center">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h1 className="truncate text-[15px] leading-tight font-semibold text-foreground">
                {meta.officialWebsite ? (
                  <a
                    href={meta.officialWebsite}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate"
                    aria-label={`${meta.fancyProviderName} · ${t('settings.provider.oauth.official_website')}`}>
                    {meta.fancyProviderName}
                  </a>
                ) : (
                  meta.fancyProviderName
                )}
              </h1>
              {readOnly && (
                <Tooltip content={t('message.tools.activity.sync')}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0 rounded-lg p-0 text-muted-foreground shadow-none hover:bg-accent/40 hover:text-foreground"
                    aria-label={t('message.tools.activity.sync')}
                    disabled={syncing}
                    onClick={() => void syncAccount()}>
                    <RefreshCw className={syncing ? 'size-3.5 animate-spin' : 'size-3.5'} aria-hidden />
                  </Button>
                </Tooltip>
              )}
              {!readOnly && meta.showApiOptionsButton && (
                <Tooltip content={t('settings.provider.api.options.label')}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0 rounded-lg p-0 text-muted-foreground shadow-none hover:bg-accent/40 hover:text-foreground"
                    aria-label={t('settings.provider.api.options.label')}
                    onClick={() => setApiOptionsOpen(true)}>
                    <Bolt className="size-3.5" aria-hidden />
                  </Button>
                </Tooltip>
              )}
            </div>
          </div>
        </div>
        {!readOnly && (
          <Switch
            checked={provider.isEnabled}
            disabled={isTogglingEnabled}
            onCheckedChange={(enabled) => void handleToggleEnabled(enabled)}
          />
        )}
      </div>
      <ProviderApiOptionsDrawer
        providerId={providerId}
        open={apiOptionsOpen}
        onClose={() => setApiOptionsOpen(false)}
      />
    </>
  )
}
