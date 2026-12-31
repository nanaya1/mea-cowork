import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import useSWRInfinite from 'swr/infinite'
import type * as z from 'zod'

import { Button, ScrollArea } from '@cherrystudio/ui'
import { rememberSkillHubDescription, rememberSkillHubIcon } from '@renderer/hooks/useSkillHubDescriptions'
import { useInstalledSkills, useInvalidateSkills } from '@renderer/hooks/useSkills'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { hasSkillHubUpdate, parseSkillHubSource } from '@shared/skillVersion'
import type { skillHubItem, skillHubPage } from '@shared/types/skillHub'

import { catalogGridClass } from '../CatalogCard'
import { SkillCatalogCard } from './SkillCatalogCard'
import { SkillCatalogDetailDialog, useMarketFields } from './SkillCatalogDetailDialog'
import { useSkillHubDetail } from './useSkillHubDetail'

const requestOptions = { shouldRetryOnError: false, revalidateOnFocus: false }

export function SkillHubCatalogView({ search }: { search: string }) {
  const { t } = useTranslation()
  const keyword = useDeferredValue(search.trim().slice(0, 200))
  const marketFields = useMarketFields()
  const [industryId, setIndustry] = useState('')
  const [domainId, setDomain] = useState('')
  const [selected, setSelected] = useState<z.infer<typeof skillHubItem> | null>(null)
  const [installing, setInstalling] = useState<string | null>(null)
  const filters = useSWR('skill.skillhub.filters', () => ipcApi.request('skill.skillhub.filters', {}), requestOptions)
  const catalog = useSWRInfinite(
    (index: number, previous: z.infer<typeof skillHubPage> | null) =>
      previous && index >= previous.pages
        ? null
        : (['skill.skillhub.list', keyword, industryId, domainId, index + 1] as const),
    ([, keyword, industryId, domainId, pageNum]) =>
      ipcApi.request('skill.skillhub.list', { keyword, industryId, domainId, pageNum }),
    { ...requestOptions, revalidateFirstPage: false }
  )
  const { data, error, isValidating, setSize } = catalog
  const firstPage = data?.[0]
  const pageCount = data?.length ?? 0
  const hasMore = (firstPage?.pages ?? 0) > pageCount
  const content = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    content.current?.closest('[data-slot="scroll-area-viewport"]')?.scrollTo({ top: 0 })
    void setSize(1).catch(() => {})
  }, [keyword, industryId, domainId, setSize])

  useEffect(() => {
    const target = sentinel.current
    if (!target || !hasMore || error || isValidating) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect()
          void setSize(pageCount + 1).catch(() => {})
        }
      },
      {
        root: target.closest('[data-slot="scroll-area-viewport"]'),
        rootMargin: '0px 0px 300px 0px'
      }
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [error, hasMore, isValidating, pageCount, setSize])

  const detail = useSkillHubDetail(selected?.id)
  const installed = useInstalledSkills()
  const invalidate = useInvalidateSkills()
  const installedSkill = (id: string) =>
    installed.skills.find((skill) => skill.sourceUrl?.startsWith(`skillhub:${id}@`))
  const installDisabled = Boolean(installing) || installed.loading || Boolean(installed.error)
  const current = detail.item ?? selected

  const currentDescription =
    current?.description ?? (current?.version === selected?.version ? selected?.description : undefined)

  async function install(item: z.infer<typeof skillHubItem>) {
    const { id, version, name } = item
    if (installing) return
    setInstalling(id)
    try {
      const { exportConflicts } = await ipcApi.request('skill.skillhub.install', { id, version })
      rememberSkillHubDescription(item)
      rememberSkillHubIcon(item)
      const title = hasSkillHubUpdate(installedSkill(id)?.sourceUrl, id, version)
        ? t('settings.skills.remote.updated')
        : t('settings.skills.installSuccess', { name })
      if (exportConflicts.length) {
        toast.warning({
          title,
          description: t('settings.skills.installExportConflict', { paths: exportConflicts.join('\n') })
        })
      } else {
        toast.success(title)
      }
    } catch (error) {
      toast.error(
        t('settings.skills.installFailed', { name }) + ': ' + (error instanceof Error ? error.message : String(error))
      )
      void catalog.mutate().catch(() => {})
      void detail.mutate().catch(() => {})
    } finally {
      try {
        await invalidate()
      } catch {
        // The install result is independent of the following catalog refresh.
      } finally {
        setInstalling(null)
      }
    }
  }

  const retry = () => void Promise.allSettled([filters.mutate(), catalog.mutate()])
  if (filters.data === null || firstPage === null) {
    return <p className="p-6 text-muted-foreground">{t('workspace.skillhub.unconfigured')}</p>
  }
  if (filters.error || (catalog.error && !firstPage)) {
    return (
      <div className="flex items-center gap-3 p-6">
        <p>{t('workspace.skillhub.unreachable')}</p>
        <Button onClick={retry} size="sm">
          {t('common.retry')}
        </Button>
      </div>
    )
  }

  const groups = [
    { label: t('workspace.skillhub.industry'), items: filters.data?.industries, value: industryId, set: setIndustry },
    { label: t('workspace.skillhub.domain'), items: filters.data?.domains, value: domainId, set: setDomain }
  ]
  const records = [
    ...new Map(catalog.data?.flatMap((page) => page?.records.map((item) => [item.id, item]) ?? [])).values()
  ]

  return (
    <ScrollArea className="h-full @container/catalog">
      <div ref={content} className="px-6 pb-2">
        {filters.data &&
          groups.map(({ label, items, value, set }) => (
            <div key={label} role="group" aria-label={label} className="mb-2 flex flex-wrap items-center gap-1">
              <span className="min-w-10 text-muted-foreground text-xs">{label}</span>
              {[{ id: '', name: t('workspace.skill_catalog.all') }, ...(items ?? [])].map(({ id, name }) => (
                <Button
                  key={id}
                  variant="ghost"
                  size="sm"
                  aria-pressed={value === id}
                  className={value === id ? 'h-7 bg-muted px-2.5 text-xs' : 'h-7 px-2.5 text-muted-foreground text-xs'}
                  onClick={() => set(id)}>
                  {name}
                </Button>
              ))}
            </div>
          ))}
        {catalog.isLoading || filters.isLoading ? (
          <p className="py-16 text-center text-muted-foreground">{t('workspace.skill_catalog.loading')}</p>
        ) : records.length === 0 ? (
          <p className="py-16 text-center text-muted-foreground">{t('workspace.skill_catalog.empty')}</p>
        ) : (
          <div className={`mt-4 ${catalogGridClass}`}>
            {records.map((item) => {
              const local = installedSkill(item.id)
              const updateAvailable = hasSkillHubUpdate(local?.sourceUrl, item.id, item.version)
              return (
                <SkillCatalogCard
                  key={item.id}
                  avatar={{ colorKey: item.id, name: item.name, iconUrl: item.iconUrl }}
                  tags={[
                    { code: 'industry', name: item.industry },
                    { code: 'domain', name: item.domain }
                  ].filter((tag) => tag.name)}
                  description={item.description}
                  version={item.version}
                  updateAvailable={updateAvailable}
                  installed={Boolean(local)}
                  installedId={local?.isGlobalEnabled ? local.id : undefined}
                  busy={installing === item.id}
                  disabled={installDisabled}
                  status={
                    updateAvailable ? t('workspace.skillhub.version_available', { version: item.version }) : undefined
                  }
                  onOpen={() => setSelected(item)}
                  onInstall={() => void install(item)}
                />
              )
            })}
          </div>
        )}
        {hasMore && (
          <div ref={sentinel} className="flex h-12 items-center justify-center">
            {catalog.error ? (
              <Button size="sm" variant="outline" onClick={() => void catalog.mutate().catch(() => {})}>
                {t('common.retry')}
              </Button>
            ) : (
              <span role="status" className="text-muted-foreground text-xs">
                {isValidating && t('common.loading')}
              </span>
            )}
          </div>
        )}
      </div>
      {selected && current && (
        <SkillCatalogDetailDialog
          name={current.name}
          avatar={{ colorKey: selected.id, name: selected.name, iconUrl: selected.iconUrl }}
          description={currentDescription}
          version={current.version}
          loading={detail.loading}
          onRetry={detail.onRetry}
          fields={marketFields({
            author: current.author ?? selected.author,
            industry: current.industry || selected.industry,
            domain: current.domain || selected.domain,
            updated: current.updatedAt ?? selected.updatedAt,
            downloadCount: current.downloadCount ?? selected.downloadCount
          })}
          installedVersion={parseSkillHubSource(installedSkill(current.id)?.sourceUrl)?.version}
          installed={Boolean(installedSkill(current.id))}
          installing={installing === current.id}
          disabled={installDisabled}
          onInstall={() => void install({ ...current, description: currentDescription })}
          onClose={() => setSelected(null)}
        />
      )}
    </ScrollArea>
  )
}
