// [enterprise] 疑似废弃视图（2026-12-15 排查）：仅在 barrel index.ts 导出与测试中引用，
// 页面运行时未挂载（技能页三个二级 tab 用 Org / SkillHub / Installed 视图）。
// 按注释保留规则暂不删除，确认废弃后可清理。
// 注意：本视图网格用的是视口断点（sm/xl/2xl），与现行唯一事实源
// CatalogCard.tsx 的 catalogGridClass（容器断点 560/840/1120，4 列封顶）不一致；
// 若此视图复活需先迁移到 catalogGridClass 保持口径统一。
import { Check, Download, List, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, ConfirmDialog, Dialog, DialogContent, DialogHeader, DialogTitle, ScrollArea } from '@cherrystudio/ui'
import { useMutation, useQuery } from '@renderer/data/hooks/useDataApi'
// MEA: 安装成功后刷新技能缓存 — 合并 upstream 后"我的安装"列表已切换到 skill.list_catalog SWR 缓存，
// 原有的 refresh: ['/skills'] 只刷新 DataApi 缓存无法触达新列表，需叠加 useInvalidateSkills()（MEA 特有接线）
import { useInvalidateSkills } from '@renderer/hooks/useSkills'
import { toast } from '@renderer/services/toast'
import type { SkillCatalogItem } from '@shared/data/api/schemas/skillCatalog'

import { CatalogAvatar } from '../CatalogCard'
import { CatalogTags } from '../CatalogTags'

interface RecommendedSkillCatalogViewProps {
  search: string
  onViewInstalled: () => void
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
    <ScrollArea className="h-full">
      <div className="mx-auto w-full px-6 py-2">
        <div className="mb-4 flex gap-1 overflow-x-auto">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIndustry('all')}
            className={industry === 'all' ? 'h-7 bg-muted px-2.5 text-xs' : 'h-7 px-2.5 text-muted-foreground text-xs'}>
            {t('workspace.skill_catalog.all')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIndustry('universal')}
            aria-pressed={industry === 'universal'}
            className={
              industry === 'universal' ? 'h-7 bg-muted px-2.5 text-xs' : 'h-7 px-2.5 text-muted-foreground text-xs'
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
                industry === item.code ? 'h-7 bg-muted px-2.5 text-xs' : 'h-7 px-2.5 text-muted-foreground text-xs'
              }>
              {item.name}
            </Button>
          ))}
        </div>

        {skills.length === 0 ? (
          <div className="py-24 text-center text-muted-foreground text-sm">{t('workspace.skill_catalog.empty')}</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {skills.map((skill) => {
              const busy = installing === skill.id
              const installed = skill.installState === 'installed'
              const nameConflict = skill.installState === 'name-conflict'
              return (
                <article
                  key={skill.id}
                  className="group relative flex min-w-0 flex-col rounded-lg border bg-background p-4 transition-colors duration-150 focus-within:border-border-strong hover:border-border-strong hover:bg-accent/30">
                  <button
                    type="button"
                    onClick={() => setSelectedSkill(skill)}
                    aria-label={skill.name}
                    className="absolute inset-0 rounded-lg outline-none"
                  />
                  <button
                    type="button"
                    disabled={installed || busy}
                    onClick={() => void handleInstall(skill)}
                    aria-label={
                      installed
                        ? t('workspace.skill_catalog.installed')
                        : nameConflict
                          ? t('workspace.skill_catalog.name_conflict')
                          : t('workspace.skill_catalog.install', { name: skill.name })
                    }
                    className="absolute top-3 right-3 z-10 grid size-7 place-items-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground disabled:cursor-default">
                    {busy ? (
                      <LoaderCircle className="size-3.5 animate-spin" />
                    ) : installed ? (
                      <Check className="size-3.5 text-success" />
                    ) : nameConflict ? (
                      <TriangleAlert className="size-3.5 text-warning" />
                    ) : (
                      <Download className="size-3.5" />
                    )}
                  </button>
                  <div className="flex min-w-0 items-center gap-2.5 pr-8">
                    {skill.logoUrl ? (
                      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border bg-white">
                        <img src={skill.logoUrl} alt="" className="size-full object-cover" />
                      </span>
                    ) : (
                      <CatalogAvatar name={skill.name} colorKey={skill.id} />
                    )}
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold text-sm">{skill.name}</h2>
                      <CatalogTags items={skill.professionalDimensions} />
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-2 min-h-10 text-muted-foreground text-xs leading-5">
                    {skill.description}
                  </p>
                </article>
              )
            })}
          </div>
        )}
      </div>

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
    </ScrollArea>
  )
}
