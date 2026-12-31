import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import type * as z from 'zod'

import { ipcApi } from '@renderer/ipc'
import type { skillHubItem } from '@shared/types/skillHub'

export function useSkillHubDetail(id?: string, installedVersion?: string) {
  const { t } = useTranslation()
  const detail = useSWR(
    id ? (['skill.skillhub.detail', id] as const) : null,
    ([, skillId]) => ipcApi.request('skill.skillhub.detail', { id: skillId }),
    { shouldRetryOnError: false, revalidateOnFocus: false }
  )
  const item = installedVersion && detail.data?.version !== installedVersion ? undefined : detail.data

  const loading = detail.isLoading
  const onRetry = detail.error ? () => void detail.mutate().catch(() => {}) : undefined

  function dialogProps(fallback: Partial<z.infer<typeof skillHubItem>>) {
    const fields: [string, string | null | undefined][] = [
      [t('marketplace.author'), item?.author ?? fallback.author],
      [t('workspace.skillhub.industry'), item?.industry || fallback.industry],
      [t('workspace.skillhub.domain'), item?.domain || fallback.domain],
      [t('message.tools.activity.projectDependencies'), (item?.dependencies ?? fallback.dependencies)?.join(' · ')]
    ]
    return {
      fields,
      guide: item?.guide ?? fallback.guide,
      loading,
      onRetry
    }
  }

  return { item, loading, onRetry, dialogProps, mutate: detail.mutate }
}
