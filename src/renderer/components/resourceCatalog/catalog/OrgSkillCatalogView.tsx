import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, EmptyState, ScrollArea, Spinner } from '@cherrystudio/ui'
import { useOrgSkills, type OrgSkillFacet, type OrgSkillItem } from '@renderer/hooks/useOrgSkills'
import { useInstalledSkills } from '@renderer/hooks/useSkills'
import { toast } from '@renderer/services/toast'
import { hasSkillUpdate } from '@shared/skillVersion'

import { catalogGridClass } from '../CatalogCard'
import { SkillCatalogCard } from './SkillCatalogCard'
import { OrgSkillDetailDialog } from './SkillCatalogDetailDialog'

// [enterprise] 组织技能卡片视图（技能首页「组织」二级 tab）
// 卡片形态对齐 RecommendedSkillCatalogView：网格 + 右上角操作按钮 + 已装 ✓ 状态。
// [enterprise] 分类/标签对齐推荐视图分工：categories 做筛选 tab（全部/并集/待分类），tags 做卡片标签行。
// 分类筛选值：'all' / 'uncategorized'（待分类）/ 具体分类 code
type CategoryFilter = 'all' | 'uncategorized' | string

// [enterprise] 组织技能目录对外数据契约：页面提升 hook 后与子视图共享同一实例
export interface OrgSkillCatalogData {
  skills: OrgSkillItem[]
  loading: boolean
  error: string | null
  install: (slug: string) => Promise<boolean>
  installing: Set<string>
  refetch: (force?: boolean) => Promise<void>
  disabledSlugs: string[]
  installedSlugs: Set<string>
  remove: (slug: string) => Promise<boolean>
}

interface OrgSkillCatalogViewProps {
  search?: string
  // [enterprise] 页面提升后的同一 catalog 实例；提供时由页面注入，组件不再重复请求
  catalog?: OrgSkillCatalogData
}

// [enterprise] 内部视图：始终接收 catalog 作为 prop，不调用 hook（避免条件 hook 与重复请求）
export function OrgSkillCatalogViewContent({
  catalog,
  search = ''
}: {
  catalog: OrgSkillCatalogData
  search?: string
}) {
  const { t } = useTranslation()
  const { skills, loading, error, install, installing, refetch, disabledSlugs, installedSlugs, remove } = catalog
  const { skills: localSkills } = useInstalledSkills()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [removing, setRemoving] = useState<Set<string>>(() => new Set())
  // [enterprise] 分类筛选（'all' | 'uncategorized' | 分类 code）
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')

  // [enterprise] 遍历技能收集分类并集（按 code 去重，保持首次出现顺序），「全部/待分类」固定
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

  const selected = visibleSkills.find((skill) => (skill.resourceId ?? skill.slug) === selectedId)

  function localMatches(skill: OrgSkillItem) {
    return localSkills.filter(({ sourceUrl }) =>
      skill.resourceId
        ? sourceUrl?.startsWith('cowork-resource:skill:') && sourceUrl.endsWith(':' + skill.resourceId)
        : sourceUrl === 'org-skill:' + skill.slug
    )
  }

  function installedVersion(skill: OrgSkillItem, matches = localMatches(skill)) {
    return skill.installedVersion ?? (matches.length === 1 ? matches[0].version : null)
  }

  function canUpdate(skill: OrgSkillItem, matches = localMatches(skill)) {
    const id = skill.resourceId ?? skill.slug
    if (!installedSlugs.has(id) || disabledSlugs.includes(id)) return false
    return hasSkillUpdate(installedVersion(skill, matches), skill.version)
  }

  const handleInstall = async (skill: OrgSkillItem) => {
    const id = skill.resourceId ?? skill.slug
    const updating = canUpdate(skill)
    if (installing.has(id) || (installedSlugs.has(id) && !updating)) return
    try {
      await install(id)
      toast.success(
        updating ? t('settings.skills.remote.updated') : t('library.org_skill.install_success', { name: skill.name })
      )
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const handleRemove = async (skill: OrgSkillItem) => {
    const id = skill.resourceId ?? skill.slug
    setRemoving((current) => new Set(current).add(id))
    try {
      await remove(id)
      toast.success(t('library.org_skill.remove_success', { name: skill.name }))
      await refetch()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRemoving((current) => {
        const next = new Set(current)
        next.delete(id)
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

  // [enterprise] 首次失败（无任何数据）才整屏报错；刷新失败（已有旧列表）转为非阻塞提示，保留旧列表
  if (error && skills.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <EmptyState title={t('common.error')} description={error} />
        <Button variant="outline" size="sm" onClick={() => void refetch(true)}>
          {t('common.refresh')}
        </Button>
      </div>
    )
  }

  return (
    <div className="@container/catalog mx-auto flex h-full w-full flex-col px-6 pb-4">
      {/* [enterprise] 刷新失败非阻塞提示：错误不覆盖已加载的旧列表，仅顶部提示 + 刷新 */}
      {error && skills.length > 0 ? (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive text-sm">
          <span className="min-w-0 flex-1 truncate">{error}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch(true)}>
            {t('common.refresh')}
          </Button>
        </div>
      ) : null}
      {/* [enterprise] 分类筛选 tab：全部 / 分类并集 / 待分类 */}
      {skills.length > 0 ? (
        <div className="mb-4 flex shrink-0 gap-1 overflow-x-auto">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCategoryFilter('all')}
            className={
              categoryFilter === 'all' ? 'h-7 bg-muted px-2.5 text-xs' : 'h-7 px-2.5 text-muted-foreground text-xs'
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
                  ? 'h-7 bg-muted px-2.5 text-xs'
                  : 'h-7 px-2.5 text-muted-foreground text-xs'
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
                ? 'h-7 bg-muted px-2.5 text-xs'
                : 'h-7 px-2.5 text-muted-foreground text-xs'
            }>
            {t('workspace.skill_catalog.uncategorized')}
          </Button>
        </div>
      ) : null}
      {skills.length === 0 ? (
        <EmptyState title={t('library.org_skill.empty_title')} className="flex-1" />
      ) : visibleSkills.length === 0 ? (
        <EmptyState title={t('common.no_results')} className="flex-1" />
      ) : (
        <ScrollArea className="-mx-3 -mt-2 flex-1" contentProps={{ className: `${catalogGridClass} px-3 pt-2 pb-4` }}>
          {visibleSkills.map((skill) => {
            const id = skill.resourceId ?? skill.slug
            const installed = installedSlugs.has(id)
            const isDisabled = disabledSlugs.includes(id)
            const matches = installed ? localMatches(skill) : []
            return (
              <SkillCatalogCard
                key={id}
                avatar={{ colorKey: id, name: skill.name, iconUrl: skill.iconUrl }}
                description={skill.description?.trim() || t('library.skill_detail.no_description')}
                tags={skill.tags}
                updateAvailable={canUpdate(skill, matches)}
                installed={installed}
                installedId={matches.length === 1 && matches[0].isGlobalEnabled ? matches[0].id : undefined}
                busy={isDisabled ? removing.has(id) : installing.has(id)}
                status={isDisabled ? t('library.org_skill.disabled_badge') : undefined}
                onOpen={() => setSelectedId(id)}
                onInstall={() => void handleInstall(skill)}
                onRemove={isDisabled ? () => void handleRemove(skill) : undefined}
              />
            )
          })}
        </ScrollArea>
      )}
      {selected && selectedId && (
        <OrgSkillDetailDialog
          skill={selected}
          installedVersion={installedVersion(selected)}
          installed={installedSlugs.has(selectedId)}
          installing={installing.has(selectedId)}
          status={disabledSlugs.includes(selectedId) ? t('library.org_skill.disabled_badge') : undefined}
          onInstall={() => void handleInstall(selected)}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  )
}

// [enterprise] 独立使用包装组件：调用 hook（保留独立使用时 hook 行为）。
// 页面级通过 catalog prop 注入已提升的同一实例；enabled=false 时内部 hook 不再发起重复请求。
export function OrgSkillCatalogView({ search = '', catalog }: OrgSkillCatalogViewProps) {
  // const [query, setQuery] = useState('')
  // [enterprise] 公共目录：所有人看到同一套公共资源，未登录也能浏览与安装。
  // 登录态仅用于设置区显示账号卡片，不再控制目录请求；会话变化由主进程可选埋点承担。
  const internalCatalog = useOrgSkills(catalog ? false : true)
  const data = catalog ?? internalCatalog
  return <OrgSkillCatalogViewContent catalog={data} search={search} />
}
