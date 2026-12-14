import { Check, Download, LoaderCircle } from 'lucide-react'
import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import useSWRInfinite from 'swr/infinite'
import type * as z from 'zod'

import { Button, ScrollArea } from '@cherrystudio/ui'
import { useInstalledSkills, useInvalidateSkills } from '@renderer/hooks/useSkills'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { type skillHubItem, type skillHubPage, skillHubSource } from '@shared/types/skillHub'

import { SkillCatalogDetailDialog } from './SkillCatalogDetailDialog'
import { SkillInitialAvatar } from './SkillInitialAvatar'

const requestOptions = { shouldRetryOnError: false, revalidateOnFocus: false }

export function SkillHubCatalogView({ search }: { search: string }) {
  const { t } = useTranslation()
  const keyword = useDeferredValue(search.trim().slice(0, 200))
  const [industryId, setIndustry] = useState('')
  const [domainId, setDomain] = useState('')
  const [selected, setSelected] = useState<(z.infer<typeof skillHubItem> & { index: number }) | null>(null)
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

  const detail = useSWR(
    selected ? (['skill.skillhub.detail', selected.id] as const) : null,
    ([, id]) => ipcApi.request('skill.skillhub.detail', { id }),
    requestOptions
  )
  const installed = useInstalledSkills()
  const invalidate = useInvalidateSkills()
  const installedOrigin = (id: string) =>
    installed.skills.find((skill) => skill.sourceUrl?.startsWith(`skillhub:${id}@`))?.sourceUrl
  const installDisabled = Boolean(installing) || installed.loading || Boolean(installed.error)
  const current = detail.data ?? selected

  async function install(id: string, version: string, name: string) {
    if (installing) return
    setInstalling(id)
    try {
      const { exportConflicts } = await ipcApi.request('skill.skillhub.install', { id, version })
      const title = t('settings.skills.installSuccess', { name })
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
    <ScrollArea className="h-full">
      <div ref={content} className="px-6 py-2">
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
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {records.map((item, index) => {
              const local = installedOrigin(item.id)
              const isInstalled = Boolean(local)
              const differentVersion = local && local !== skillHubSource(item.id, item.version)
              const busy = installing === item.id
              return (
                <article
                  key={item.id}
                  className="group relative min-w-0 rounded-lg border bg-background p-4 focus-within:border-border-strong hover:border-border-strong hover:bg-accent/30">
                  <button
                    type="button"
                    className="absolute inset-0 rounded-lg"
                    aria-label={item.name}
                    onClick={() => setSelected({ ...item, index })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute top-3 right-3 z-10 size-7"
                    disabled={installDisabled || isInstalled}
                    aria-label={
                      isInstalled
                        ? t('workspace.skill_catalog.installed')
                        : t('workspace.skill_catalog.install', { name: item.name })
                    }
                    onClick={() => void install(item.id, item.version, item.name)}>
                    {busy ? (
                      <LoaderCircle className="size-3.5 animate-spin" />
                    ) : isInstalled ? (
                      <Check className="size-3.5 text-success" />
                    ) : (
                      <Download className="size-3.5" />
                    )}
                  </Button>
                  <div className="flex min-w-0 items-center gap-2.5 pr-8">
                    <SkillInitialAvatar source="skillhub" name={item.name} index={index} iconUrl={item.iconUrl} />
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold text-sm">{item.name}</h2>
                      <p className="truncate text-muted-foreground text-xs">
                        {[item.industry, item.domain].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-2 min-h-10 text-muted-foreground text-xs leading-5">
                    {item.description}
                  </p>
                  {differentVersion && (
                    <p className="text-muted-foreground text-xs">
                      {t('workspace.skillhub.version_available', { version: item.version })}
                    </p>
                  )}
                </article>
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
          avatar={{ source: 'skillhub', name: selected.name, index: selected.index, iconUrl: selected.iconUrl }}
          description={current.description ?? selected.description}
          version={current.version}
          fields={[
            [t('marketplace.author'), current.author ?? selected.author],
            [t('workspace.skillhub.industry'), current.industry || selected.industry],
            [t('workspace.skillhub.domain'), current.domain || selected.domain],
            [t('message.tools.activity.projectDependencies'), current.dependencies.join(' · ')]
          ]}
          guide={current.guide ?? selected.guide}
          loading={detail.isLoading}
          onRetry={detail.error ? () => void detail.mutate().catch(() => {}) : undefined}
          installed={Boolean(installedOrigin(current.id))}
          installing={installing === current.id}
          disabled={installDisabled}
          onInstall={() => void install(current.id, current.version, current.name)}
          onClose={() => setSelected(null)}
        />
      )}
    </ScrollArea>
  )
}
