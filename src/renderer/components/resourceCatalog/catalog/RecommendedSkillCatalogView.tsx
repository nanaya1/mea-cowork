import { Check, Download, List, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  ScrollArea,
  Tooltip
} from '@cherrystudio/ui'
import { useMutation, useQuery } from '@renderer/data/hooks/useDataApi'
// MEA: 安装成功后刷新技能缓存 — 合并 upstream 后"我的安装"列表已切换到 skill.list_catalog SWR 缓存，
// 原有的 refresh: ['/skills'] 只刷新 DataApi 缓存无法触达新列表，需叠加 useInvalidateSkills()（MEA 特有接线）
import { useInvalidateSkills } from '@renderer/hooks/useSkills'
import { toast } from '@renderer/services/toast'
import type { SkillCatalogItem } from '@shared/data/api/schemas/skillCatalog'

import { CatalogPreviewCard, catalogPreviewGridClass } from '../CatalogCard'
import { CatalogDownloadButton } from '../CatalogCardAction'

interface RecommendedSkillCatalogViewProps {
  search: string
  onViewInstalled: () => void
}

// [enterprise] 导出供组织技能卡片复用（溢出测量 +N 逻辑与推荐视图保持一致）
export function SkillDimensionTags({ items }: { items: SkillCatalogItem['professionalDimensions'] }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [visibleCount, setVisibleCount] = useState(items.length)

  const measure = useCallback(() => {
    const container = containerRef.current
    const measureRow = measureRef.current
    if (!container || !measureRow) return

    const tags = Array.from(measureRow.children) as HTMLElement[]
    const availableWidth = container.clientWidth
    const gap = 4
    const widths = tags.map((tag) => tag.offsetWidth)
    const totalWidth = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * gap
    if (totalWidth <= availableWidth) {
      setVisibleCount(items.length)
      return
    }

    let nextVisibleCount = 0
    let usedWidth = 0
    for (let index = 0; index < widths.length; index += 1) {
      const remainingCount = items.length - index
      const overflowWidth = Math.max(24, 12 + String(remainingCount).length * 6)
      const nextWidth = usedWidth + (index > 0 ? gap : 0) + widths[index] + gap + overflowWidth
      if (nextWidth > availableWidth) break
      usedWidth += (index > 0 ? gap : 0) + widths[index]
      nextVisibleCount = index + 1
    }
    setVisibleCount(nextVisibleCount)
  }, [items])

  useEffect(() => {
    measure()
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [measure])

  const hiddenItems = items.slice(visibleCount)

  return (
    <div ref={containerRef} className="relative mt-1 min-h-4 min-w-0 overflow-visible">
      <div ref={measureRef} aria-hidden className="pointer-events-none absolute flex gap-1 opacity-0">
        {items.map((item) => (
          <span
            key={item.code}
            className="inline-flex h-4 shrink-0 items-center justify-center whitespace-nowrap rounded bg-muted px-1.5 text-[10px] leading-none">
            {item.name}
          </span>
        ))}
      </div>
      <div className="flex min-w-0 items-center gap-1">
        {items.slice(0, visibleCount).map((item) => (
          <span
            key={item.code}
            className="inline-flex h-4 shrink-0 items-center justify-center whitespace-nowrap rounded bg-muted px-1.5 text-[10px] text-muted-foreground leading-none">
            {item.name}
          </span>
        ))}
        {hiddenItems.length > 0 ? (
          <Tooltip
            placement="top"
            asChild
            content={
              <div className="flex max-w-56 flex-wrap gap-1">
                {hiddenItems.map((item) => (
                  <span key={item.code}>{item.name}</span>
                ))}
              </div>
            }>
            <span
              tabIndex={0}
              className="relative z-10 inline-flex h-4 shrink-0 items-center justify-center whitespace-nowrap rounded bg-muted px-1.5 text-[10px] text-muted-foreground leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring">
              +{hiddenItems.length}
            </span>
          </Tooltip>
        ) : null}
      </div>
    </div>
  )
}

export function RecommendedSkillCatalogView({ search, onViewInstalled }: RecommendedSkillCatalogViewProps) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage?.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
  const { data, isLoading, error, refetch } = useQuery('/skill-catalog', { query: { locale } })
  const [industry, setIndustry] = useState<string>('all')
  const [installing, setInstalling] = useState<string | null>(null)
  const [selectedSkill, setSelectedSkill] = useState<SkillCatalogItem | null>(null)
  const [conflictingSkill, setConflictingSkill] = useState<SkillCatalogItem | null>(null)
  const install = useMutation('POST', '/skill-catalog/:catalogSkillId/install', {
    refresh: ['/skill-catalog', '/skills']
  })
  // MEA: 见顶部注释 — 安装成功后显式失效"我的安装"列表缓存（skill.list_catalog + /skills）
  const invalidateSkills = useInvalidateSkills()

  const skills = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return (data?.skills ?? [])
      .filter((skill) => {
        const matchesIndustry =
          industry === 'all' ||
          (industry === 'universal' && skill.industryScope === 'universal') ||
          skill.industries.some((item) => item.code === industry)
        const haystack = [
          skill.name,
          skill.description,
          ...skill.industries.map((item) => item.name),
          ...skill.professionalDimensions.map((item) => item.name)
        ]
          .join(' ')
          .toLocaleLowerCase()
        return matchesIndustry && (!query || haystack.includes(query))
      })
      .sort((left, right) => Number(left.installState === 'installed') - Number(right.installState === 'installed'))
  }, [data?.skills, industry, search])

  const handleInstall = async (skill: SkillCatalogItem) => {
    if (skill.installState === 'name-conflict') {
      setSelectedSkill(null)
      setConflictingSkill(skill)
      return
    }
    if (skill.installState === 'installed' || installing) return
    setInstalling(skill.id)
    try {
      const result = await install.trigger({ params: { catalogSkillId: skill.id } })
      // MEA: 安装成功后刷新"我的安装"列表缓存，否则列表不出现新技能（见顶部注释）
      void invalidateSkills().catch(() => {})
      setSelectedSkill((current) =>
        current?.id === skill.id
          ? { ...current, installState: 'installed', installedSkillId: result.installedSkillId }
          : current
      )
    } catch (error) {
      // A failed install may have been rejected as a folder-name conflict server-side; refresh so
      // the card flips from the install button to the warning state.
      void refetch()
      toast.error(
        t('settings.skills.installFailed', { name: skill.name }) + (error instanceof Error ? `: ${error.message}` : '')
      )
    } finally {
      setInstalling(null)
    }
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        {t('workspace.skill_catalog.loading')}
      </div>
    )
  }
  if (error) {
    return (
      <div className="flex h-full items-center justify-center text-destructive">
        {t('workspace.skill_catalog.load_failed')}
      </div>
    )
  }

  return (
    <div className="mx-auto flex h-full min-h-0 w-full flex-col pt-3">
      <div className="mx-6 mb-4 flex shrink-0 gap-1 overflow-x-auto">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIndustry('all')}
          className={industry === 'all' ? 'h-8 bg-muted px-2.5 text-xs' : 'h-8 px-2.5 text-muted-foreground text-xs'}>
          {t('workspace.skill_catalog.all')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIndustry('universal')}
          aria-pressed={industry === 'universal'}
          className={
            industry === 'universal' ? 'h-8 bg-muted px-2.5 text-xs' : 'h-8 px-2.5 text-muted-foreground text-xs'
          }>
          {t('workspace.skill_catalog.universal')}
        </Button>
        {data?.industries.map((item) => (
          <Button
            key={item.code}
            variant="ghost"
            size="sm"
            onClick={() => setIndustry(item.code)}
            className={
              industry === item.code ? 'h-8 bg-muted px-2.5 text-xs' : 'h-8 px-2.5 text-muted-foreground text-xs'
            }>
            {item.name}
          </Button>
        ))}
      </div>

      <ScrollArea className="flex-1" contentProps={{ className: 'px-6' }}>
        {skills.length === 0 ? (
          <div className="py-24 text-center text-muted-foreground text-sm">{t('workspace.skill_catalog.empty')}</div>
        ) : (
          <div className={catalogPreviewGridClass}>
            {skills.map((skill) => {
              const busy = installing === skill.id
              const installed = skill.installState === 'installed'
              const nameConflict = skill.installState === 'name-conflict'
              return (
                <CatalogPreviewCard
                  key={skill.id}
                  avatar={{ name: skill.name, colorKey: skill.id, iconUrl: skill.logoUrl }}
                  description={skill.description}
                  metadata={<SkillDimensionTags items={skill.professionalDimensions} />}
                  onOpen={() => setSelectedSkill(skill)}
                  actions={
                    <CatalogDownloadButton
                      busy={busy}
                      disabled={installed}
                      onClick={() => void handleInstall(skill)}
                      label={
                        installed
                          ? t('workspace.skill_catalog.installed')
                          : nameConflict
                            ? t('workspace.skill_catalog.name_conflict')
                            : t('workspace.skill_catalog.install', { name: skill.name })
                      }>
                      {installed ? (
                        <Check className="size-3.5 text-success" />
                      ) : nameConflict ? (
                        <TriangleAlert className="size-3.5 text-warning" />
                      ) : null}
                    </CatalogDownloadButton>
                  }
                />
              )
            })}
          </div>
        )}
      </ScrollArea>

      <Dialog open={selectedSkill !== null} onOpenChange={(open) => !open && setSelectedSkill(null)}>
        <DialogContent size="xl" className="gap-0 overflow-hidden p-0">
          {selectedSkill ? (
            <div className="px-8 py-7">
              <DialogHeader className="pr-8 text-left">
                <div className="flex min-w-0 items-start gap-4">
                  {selectedSkill.logoUrl ? (
                    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border bg-white">
                      <img src={selectedSkill.logoUrl} alt="" className="size-full object-cover" />
                    </span>
                  ) : (
                    <span
                      className="grid size-16 shrink-0 place-items-center rounded-full font-semibold text-xl"
                      style={{ backgroundColor: '#eaf6ed', color: '#39734b' }}>
                      {Array.from(selectedSkill.name)[0]}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 pt-0.5">
                    <DialogTitle className="truncate text-xl leading-7">{selectedSkill.name}</DialogTitle>
                    <Button
                      type="button"
                      size="sm"
                      disabled={selectedSkill.installState === 'installed' || installing !== null}
                      onClick={() => void handleInstall(selectedSkill)}
                      className="mt-3 min-w-20 gap-2">
                      {installing === selectedSkill.id ? (
                        <LoaderCircle className="size-3.5 animate-spin" />
                      ) : selectedSkill.installState === 'installed' ? (
                        <Check className="size-3.5" />
                      ) : selectedSkill.installState === 'name-conflict' ? (
                        <TriangleAlert className="size-3.5" />
                      ) : (
                        <Download className="size-3.5" />
                      )}
                      {selectedSkill.installState === 'installed'
                        ? t('workspace.skill_catalog.installed')
                        : selectedSkill.installState === 'name-conflict'
                          ? t('workspace.skill_catalog.name_conflict')
                          : t('settings.skills.install')}
                    </Button>
                  </div>
                </div>
              </DialogHeader>

              <p className="mt-5 max-w-3xl text-muted-foreground text-sm leading-6">{selectedSkill.description}</p>

              <section className="mt-7" aria-labelledby="catalog-skill-basic-info">
                <h3 id="catalog-skill-basic-info" className="flex items-center gap-2 font-medium text-sm">
                  <List className="size-4" />
                  {t('workspace.skill_catalog.basic_info')}
                </h3>
                <dl className="mt-3 rounded-lg bg-muted/60 px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-6">
                    <dt className="text-muted-foreground">{t('workspace.skill_catalog.version')}</dt>
                    <dd className="font-medium tabular-nums">
                      {selectedSkill.version === 'unknown'
                        ? locale === 'zh-CN'
                          ? '未知'
                          : 'Unknown'
                        : `v${selectedSkill.version}`}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={conflictingSkill !== null}
        onOpenChange={(open) => !open && setConflictingSkill(null)}
        title={t('workspace.skill_catalog.name_conflict_title')}
        description={
          conflictingSkill
            ? t('workspace.skill_catalog.name_conflict_description', { name: conflictingSkill.name })
            : undefined
        }
        confirmText={t('workspace.skill_catalog.name_conflict_action')}
        cancelText={t('workspace.skill_catalog.name_conflict_cancel')}
        onConfirm={onViewInstalled}
      />
    </div>
  )
}
