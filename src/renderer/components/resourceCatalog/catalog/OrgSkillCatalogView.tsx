import { Check, LoaderCircle, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, EmptyState, ScrollArea, Spinner, Tooltip } from '@cherrystudio/ui'
import { useOrgSkills, type OrgSkillFacet, type OrgSkillItem } from '@renderer/hooks/useOrgSkills'
import { toast } from '@renderer/services/toast'

import { CatalogPreviewCard, catalogPreviewGridClass } from '../CatalogCard'
import { CatalogDownloadButton } from '../CatalogCardAction'
import { SkillDimensionTags } from './RecommendedSkillCatalogView'
import { SkillCatalogDetailDialog } from './SkillCatalogDetailDialog'

// [enterprise] 组织技能卡片视图（技能首页「组织」二级 tab）
// 卡片形态对齐 RecommendedSkillCatalogView：网格 + 右上角操作按钮 + 已装 ✓ 状态。
// [enterprise] categories 用于分类筛选，tags 用于卡片标签。
// 分类筛选值：'all' / 'uncategorized'（待分类）/ 具体分类 code
type CategoryFilter = 'all' | 'uncategorized' | string

interface OrgSkillCatalogViewProps {
  search?: string
}

export function OrgSkillCatalogView({ search = '' }: OrgSkillCatalogViewProps) {
  const { t } = useTranslation()
  // const [query, setQuery] = useState('')
  // [enterprise] 公共目录：所有人看到同一套公共资源，未登录也能浏览与安装。
  // 登录态仅用于设置区显示账号卡片，不再控制目录请求；会话变化由主进程可选埋点承担。
  const { skills, loading, error, install, installing, refetch, disabledSlugs, installedSlugs, remove } =
    useOrgSkills(true)
  const [removing, setRemoving] = useState<Set<string>>(() => new Set())
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selectedSkill = skills.find((skill) => skill.resourceKey === selectedKey)
  // [enterprise] 分类筛选（'all' | 'uncategorized' | 分类 code）
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')

  // [enterprise] 按 code 去重，保持分类首次出现的顺序。
  const categoryFacets = useMemo(() => {
    const byCode = new Map<string, OrgSkillFacet>()
    for (const skill of skills) {
      for (const category of skill.categories ?? []) {
        if (!byCode.has(category.code)) byCode.set(category.code, category)
      }
    }
    return Array.from(byCode.values())
  }, [skills])

  const visibleSkills = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase()
    return skills.filter((skill) => {
      const matchesCategory =
        categoryFilter === 'all' ||
        (categoryFilter === 'uncategorized'
          ? (skill.categories?.length ?? 0) === 0
          : skill.categories?.some((item) => item.code === categoryFilter))
      if (!matchesCategory) return false
      if (!normalized) return true
      // 搜索范围与推荐视图一致：名称/描述/slug + 分类/标签名
      return [
        skill.name,
        skill.description,
        skill.slug,
        ...(skill.categories ?? []).map((item) => item.name),
        ...(skill.tags ?? []).map((item) => item.name)
      ].some((value) => value?.toLocaleLowerCase().includes(normalized))
    })
  }, [skills, categoryFilter, search])

  const handleInstall = async (skill: OrgSkillItem) => {
    // if (installing.has(skill.slug) || installedSlugs.has(skill.slug)) return
    // MEA:enterprise-java-resources 同名资源的操作与状态仅按稳定键隔离。
    if (installing.has(skill.resourceKey) || installedSlugs.has(skill.resourceKey)) return
    try {
      // await install(skill.slug)
      await install(skill.resourceKey)
      toast.success(t('library.org_skill.install_success', { name: skill.name }))
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const handleRemove = async (skill: OrgSkillItem) => {
    // setRemoving((current) => new Set(current).add(skill.slug))
    if (removing.has(skill.resourceKey)) return
    setRemoving((current) => new Set(current).add(skill.resourceKey))
    try {
      // await remove(skill.slug)
      await remove(skill.resourceKey)
      toast.success(t('library.org_skill.remove_success', { name: skill.name }))
      await refetch()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRemoving((current) => {
        const next = new Set(current)
        // next.delete(skill.slug)
        next.delete(skill.resourceKey)
        return next
      })
    }
  }

  if (loading && skills.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner text={t('common.loading')} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <EmptyState title={t('common.error')} description={error} />
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          {t('common.refresh')}
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex h-full w-full flex-col pt-3 pb-4">
      {skills.length > 0 ? (
        <div className="mx-6 mb-4 flex shrink-0 gap-1 overflow-x-auto">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCategoryFilter('all')}
            className={
              categoryFilter === 'all' ? 'h-8 bg-muted px-2.5 text-xs' : 'h-8 px-2.5 text-muted-foreground text-xs'
            }>
            {t('workspace.skill_catalog.all')}
          </Button>
          {categoryFacets.map((item) => (
            <Button
              key={item.code}
              variant="ghost"
              size="sm"
              onClick={() => setCategoryFilter(item.code)}
              className={
                categoryFilter === item.code
                  ? 'h-8 bg-muted px-2.5 text-xs'
                  : 'h-8 px-2.5 text-muted-foreground text-xs'
              }>
              {item.name}
            </Button>
          ))}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCategoryFilter('uncategorized')}
            aria-pressed={categoryFilter === 'uncategorized'}
            className={
              categoryFilter === 'uncategorized'
                ? 'h-8 bg-muted px-2.5 text-xs'
                : 'h-8 px-2.5 text-muted-foreground text-xs'
            }>
            {t('workspace.skill_catalog.uncategorized')}
          </Button>
        </div>
      ) : null}
      {skills.length === 0 ? (
        <EmptyState
          title={t('library.org_skill.empty_title')}
          description={t('library.org_skill.empty_description')}
          className="mx-6 flex-1"
        />
      ) : visibleSkills.length === 0 ? (
        <EmptyState title={t('common.no_results')} className="mx-6 flex-1" />
      ) : (
        <ScrollArea className="flex-1 px-6" contentProps={{ className: `${catalogPreviewGridClass} pb-4` }}>
          {visibleSkills.map((skill) => {
            // const busy = installing.has(skill.slug)
            // const isInstalled = installedSlugs.has(skill.slug)
            // const isDisabled = disabledSlugs.includes(skill.slug)
            // const isRemoving = removing.has(skill.slug)
            const busy = installing.has(skill.resourceKey)
            const isInstalled = installedSlugs.has(skill.resourceKey)
            const isDisabled = disabledSlugs.includes(skill.resourceKey)
            const isRemoving = removing.has(skill.resourceKey)
            return (
              <CatalogPreviewCard
                key={skill.resourceKey}
                avatar={{ name: skill.name, colorKey: skill.resourceKey, iconUrl: skill.iconUrl }}
                description={skill.description}
                metadata={
                  (skill.tags?.length ?? 0) > 0 ? (
                    <SkillDimensionTags items={skill.tags ?? []} />
                  ) : (
                    <span className="text-foreground-tertiary text-xs">v{skill.version}</span>
                  )
                }
                status={
                  isDisabled ? (
                    <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-foreground-tertiary text-[11px] leading-none">
                      {t('library.org_skill.disabled_badge')}
                    </span>
                  ) : undefined
                }
                onOpen={() => setSelectedKey(skill.resourceKey)}
                actions={
                  isDisabled ? (
                    <Tooltip
                      placement="top"
                      asChild
                      content={<div className="max-w-56">{t('library.org_skill.disabled_badge')}</div>}>
                      {/* 按钮形态与推荐技能卡片操作按钮对齐（裸 button + hover 边框底色），仅图标换成删除 */}
                      <button
                        type="button"
                        disabled={isRemoving}
                        aria-label={t('library.org_skill.remove')}
                        onClick={() => void handleRemove(skill)}
                        className="grid size-7 place-items-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground disabled:cursor-default">
                        {isRemoving ? (
                          <LoaderCircle className="size-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="size-3.5" />
                        )}
                      </button>
                    </Tooltip>
                  ) : (
                    <CatalogDownloadButton
                      busy={busy}
                      disabled={isInstalled}
                      onClick={() => void handleInstall(skill)}
                      label={
                        isInstalled
                          ? t('library.org_skill.installed')
                          : busy
                            ? t('library.org_skill.installing')
                            : t('library.org_skill.install')
                      }>
                      {isInstalled ? <Check className="size-3.5 text-success" /> : null}
                    </CatalogDownloadButton>
                  )
                }
              />
            )
          })}
        </ScrollArea>
      )}
      {selectedSkill && (
        <SkillCatalogDetailDialog
          name={selectedSkill.name}
          avatar={{ name: selectedSkill.name, colorKey: selectedSkill.resourceKey, iconUrl: selectedSkill.iconUrl }}
          description={selectedSkill.description}
          version={selectedSkill.version}
          fields={[
            [t('marketplace.categories'), selectedSkill.categories?.map(({ name }) => name).join(' · ')],
            [t('library.config.basic.tags'), selectedSkill.tags?.map(({ name }) => name).join(' · ')]
          ]}
          installed={installedSlugs.has(selectedSkill.resourceKey)}
          installing={installing.has(selectedSkill.resourceKey)}
          status={disabledSlugs.includes(selectedSkill.resourceKey) ? t('library.org_skill.disabled_badge') : undefined}
          onInstall={
            installedSlugs.has(selectedSkill.resourceKey) || disabledSlugs.includes(selectedSkill.resourceKey)
              ? undefined
              : () => void handleInstall(selectedSkill)
          }
          onClose={() => setSelectedKey(null)}
        />
      )}
    </div>
  )
}
