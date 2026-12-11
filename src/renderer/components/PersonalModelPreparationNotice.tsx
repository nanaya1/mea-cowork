import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'

import { Button } from '@cherrystudio/ui'
import { ipcApi } from '@renderer/ipc'

/** 登录后的提示只查询主进程状态；远端轮询由主进程统一管理，页面卸载不会重复启动。 */
export function PersonalModelPreparationNotice() {
  const { t } = useTranslation()
  const [retrying, setRetrying] = useState(false)
  const { data: status, mutate } = useSWR(
    'enterprise.personal.model_setup_status',
    () => ipcApi.request('enterprise.personal.model_setup_status'),
    {
      refreshInterval: (value) => (retrying || value === 'not_synced' || value === 'preparing' ? 1000 : 0),
      shouldRetryOnError: false
    }
  )
  if (status !== 'preparing' && status !== 'preparing_timeout' && status !== 'sync_failed') return null

  const retry = async () => {
    setRetrying(true)
    try {
      await ipcApi.request('enterprise.personal.sync_models')
    } catch {
      // 同步结果通过主进程状态展示，保留重试入口。
    } finally {
      setRetrying(false)
      void mutate()
    }
  }

  return (
    <aside className="fixed right-4 bottom-4 z-50 max-w-sm space-y-3 rounded-lg border bg-card p-4 text-card-foreground shadow-md">
      <p role="status" className="text-sm">
        {t(
          status === 'preparing'
            ? 'settings.provider.xuelang.preparing'
            : status === 'preparing_timeout'
              ? 'settings.provider.xuelang.preparing_timeout'
              : 'settings.models.manage.sync_pull_failed'
        )}
      </p>
      {status !== 'preparing' && (
        <Button variant="outline" size="sm" loading={retrying} onClick={() => void retry()}>
          {t('settings.models.toolbar.pull_short')}
        </Button>
      )}
    </aside>
  )
}
