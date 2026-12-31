import { ChevronDown, FolderSearch, Import, Plus, Search, Trash2 } from 'lucide-react'
import { type KeyboardEvent, lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Alert,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  ScrollArea,
  Skeleton
} from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { ResourceDeleteConfirmDialog } from '@renderer/components/resourceCatalog/dialogs/delete'
import type { useResourceCatalogController } from '@renderer/hooks/resourceCatalog'
import { ipcApi } from '@renderer/ipc'
import type { ResourceItem } from '@renderer/types/resourceCatalog'
import { cn } from '@renderer/utils/style'

import { CatalogCardContent, catalogPreviewCardClass, catalogPreviewGridClass } from '../CatalogCard'
import { ResourceCatalogSearchInput } from '../ResourceCatalogSearchInput'
import { SkillGlobalToggle } from './ResourceCards'
import { SkillCatalogDetailDialog } from './SkillCatalogDetailDialog'

export { getCatalogInitial as getSkillInitial } from '../CatalogCard'

const ResourceCatalogDialogs = lazy(() =>
  import('./ResourceCatalogDialogs').then((module) => ({ default: module.ResourceCatalogDialogs }))
)

const logger = loggerService.withContext('SkillCatalogView')

// [enterprise] T0 筛选类型扩展 'org'，原类型注释保留
// export type SkillSourceFilter = 'all' | 'builtin' | 'marketplace' | 'custom'
export type SkillSourceFilter = 'all' | 'builtin' | 'marketplace' | 'custom' | 'org'
type SkillResource = Extract<ResourceItem, { type: 'skill' }>
type SkillController = ReturnType<typeof useResourceCatalogController>

// [enterprise] T0 新增 'org'（企业下发）来源分组，原集合注释保留
// const CUSTOM_SKILL_SOURCES = new Set(['local', 'zip', 'system'])
const CUSTOM_SKILL_SOURCES = new Set(['local', 'zip', 'system'])
const ORG_SKILL_SOURCES = new Set(['org'])

export function isOrgSkill(source: string, sourceUrl?: string | null): boolean {
  return ORG_SKILL_SOURCES.has(source) || sourceUrl?.startsWith('org-skill:') === true
}

export function getSkillSourceFilter(
  source: string,
  sourceUrl?: string | null
): Exclude<SkillSourceFilter, 'all'> | null {
  if (source === 'builtin') return 'builtin'
  if (source === 'marketplace') return 'marketplace'
  if (isOrgSkill(source, sourceUrl)) return 'org' // [enterprise] org → 组织分组
  if (CUSTOM_SKILL_SOURCES.has(source)) return 'custom'
  return null
}

export function SkillCatalogHeaderActions({
  controller,
  showSearch = true,
  showAdd = true
}: {
  controller: SkillController
  showSearch?: boolean
  showAdd?: boolean
}) {
  const { t } = useTranslation()
  const { gridProps } = controller

  return (
    <div className="flex min-w-0 items-center gap-2">
      {showSearch ? (
        <ResourceCatalogSearchInput
          value={gridProps.search}
          onValueChange={gridProps.onSearchChange}
          placeholder={t('library.toolbar.search_placeholder')}
          className="w-64 max-w-[32vw] max-lg:w-40"
        />
      ) : null}
      {/* [enterprise] 组织技能入口已迁移至技能首页「组织」二级 tab，顶层按钮停用（原块注释保留，回滚即取消注释） */}
      {/* {gridProps.onOpenOrgSkills ? (
        <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={gridProps.onOpenOrgSkills}>
          <Building2 className="size-3.5" />
          <span>{t('library.skill_add.org_skills')}</span>
        </Button>
      ) : null} */}
      {showAdd ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" className="h-8 shrink-0">
              <Plus className="size-3.5" />
              <span className="max-lg:sr-only">{t('library.skill_add.add')}</span>
              <ChevronDown className="size-3.5 max-lg:hidden" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40">
            {/* [enterprise] 组织技能已提升为顶层按钮，下拉不再包含该项 */}
            <DropdownMenuItem onSelect={gridProps.onOpenSkillMarketplace} className="gap-2">
              <Search className="size-3.5" />
              <span>{t('library.skill_add.online_search')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={gridProps.onOpenSystemSkills} className="gap-2">
              <FolderSearch className="size-3.5" />
              <span>{t('library.skill_add.system_search')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => gridProps.onCreate('skill')} className="gap-2">
              <Import className="size-3.5" />
              <span>{t('library.skill_add.local_import')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}

export function SkillCatalogDialogs({ controller }: { controller: SkillController }) {
  const { dialogs, refetch } = controller

  return (
    <>
      <ResourceDeleteConfirmDialog resource={dialogs.deleteConfirm} onClose={() => dialogs.setDeleteConfirm(null)} />
      <Suspense fallback={null}>
        <ResourceCatalogDialogs dialogs={dialogs} onRefetch={refetch} resourceType="skill" />
      </Suspense>
    </>
  )
}

export function SkillCatalogView({
  controller,
  secondary = false,
  showDialogs = true
}: {
  controller: SkillController
  secondary?: boolean
  showDialogs?: boolean
}) {
  const { t } = useTranslation()
  const { resourceError, refetch, gridProps } = controller
  const [sourceFilter, setSourceFilter] = useState<SkillSourceFilter>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all')
  const [iconUrls, setIconUrls] = useState<Record<string, string>>({})
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null)
  const resources = gridProps.resources.filter((resource): resource is SkillResource => resource.type === 'skill')
  const selectedSkill = resources.find(({ id }) => id === selectedSkillId)
  const iconSkillIds = useMemo(
    () =>
      gridProps.resources
        .filter(
          (resource): resource is SkillResource => resource.type === 'skill' && Boolean(resource.raw.iconFileName)
        )
        .map((resource) => resource.id),
    [gridProps.resources]
  )

  useEffect(() => {
    let cancelled = false
    if (iconSkillIds.length === 0) {
      setIconUrls({})
      return
    }

    ipcApi
      .request('skill.icons.resolve', { skillIds: iconSkillIds })
      .then((urls) => {
        if (!cancelled) setIconUrls(urls)
      })
      .catch((error) => {
        if (!cancelled) setIconUrls({})
        logger.warn('Failed to resolve skill icons', { error })
      })
    return () => {
      cancelled = true
    }
  }, [iconSkillIds])

  const counts = useMemo(() => {
    // [enterprise] T0 增加 org 计数
    const next: Record<SkillSourceFilter, number> = {
      all: resources.length,
      builtin: 0,
      marketplace: 0,
      custom: 0,
      org: 0
    }
    for (const resource of resources) {
      const group = getSkillSourceFilter(resource.raw.source, resource.raw.sourceUrl)
      if (group) next[group] += 1
    }
    return next
  }, [resources])

  const visibleResources = resources.filter(({ raw }) => {
    if (secondary) return statusFilter === 'all' || raw.isGlobalEnabled === (statusFilter === 'enabled')
    return sourceFilter === 'all' || getSkillSourceFilter(raw.source, raw.sourceUrl) === sourceFilter
  })

  const statusFilters = [
    { value: 'all', label: t('common.all') },
    { value: 'enabled', label: t('common.enabled') },
    { value: 'disabled', label: t('library.config.tools.inactive_badge') }
  ] as const

  const filters: Array<{ value: SkillSourceFilter; label: string }> = [
    { value: 'all', label: t('common.all') },
    { value: 'org', label: t('workspace.skillsConnectors.sources.org') }, // [enterprise] 组织
    { value: 'builtin', label: t('workspace.skillsConnectors.sources.builtin') },
    { value: 'marketplace', label: t('workspace.skillsConnectors.sources.marketplace') },
    { value: 'custom', label: t('workspace.skillsConnectors.sources.custom') }
  ]
  const hasSearch = Boolean(gridProps.search.trim())

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {resourceError ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <Alert
            type="error"
            showIcon
            message={t('common.error')}
            description={resourceError.message}
            action={
              <Button variant="outline" size="sm" onClick={refetch}>
                {t('common.retry')}
              </Button>
            }
            className="max-w-lg rounded-md px-4 py-3 shadow-none"
          />
        </div>
      ) : (
        <>
          <div className={secondary ? 'shrink-0 px-6 pt-3 pb-4' : 'shrink-0 px-6 pt-7 pb-4'}>
            {secondary ? (
              <div className="flex w-full flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label={t('settings.mcp.filter.label')}
                  className="flex min-w-0 flex-wrap gap-1">
                  {statusFilters.map(({ value, label }) => (
                    <Button
                      key={value}
                      role="tab"
                      aria-selected={statusFilter === value}
                      variant={statusFilter === value ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => setStatusFilter(value)}
                      className="h-8 rounded-md px-3 font-normal">
                      {label}
                    </Button>
                  ))}
                </div>
                <SkillCatalogHeaderActions controller={controller} showAdd={false} showSearch={false} />
              </div>
            ) : (
              <>
                <div className="flex items-baseline gap-2">
                  <h2 className="font-semibold text-xl">{t('workspace.skillsConnectors.mySkills')}</h2>
                  <span className="text-foreground-tertiary text-xs">
                    {gridProps.resources.length} {t('settings.skills.installed')}
                  </span>
                </div>
                <div className="mt-4 flex w-full flex-wrap items-center justify-between gap-3">
                  <div
                    role="tablist"
                    aria-label={t('workspace.skillsConnectors.sourceFilter')}
                    className="flex min-w-0 flex-wrap gap-1">
                    {filters.map((filter) => (
                      <Button
                        key={filter.value}
                        role="tab"
                        aria-selected={sourceFilter === filter.value}
                        variant={sourceFilter === filter.value ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => setSourceFilter(filter.value)}
                        className="h-8 gap-1.5 rounded-md px-3 font-normal">
                        <span>{filter.label}</span>
                        <span className="text-foreground-tertiary text-xs tabular-nums">{counts[filter.value]}</span>
                      </Button>
                    ))}
                  </div>
                  <SkillCatalogHeaderActions controller={controller} />
                </div>
              </>
            )}
          </div>

          <ScrollArea className="min-h-0 flex-1" contentProps={{ className: cn('px-6', !secondary && 'pb-6') }}>
            {gridProps.isLoading ? (
              <SkillGridLoading />
            ) : visibleResources.length === 0 ? (
              <EmptyState
                title={hasSearch ? t('library.empty_state.no_match_title') : t('library.empty_state.title')}
                description={
                  hasSearch ? t('library.empty_state.no_match_description') : t('library.empty_state.description')
                }
                className="py-20"
              />
            ) : (
              <div className={catalogPreviewGridClass} role="list">
                {visibleResources.map((resource) => (
                  <SkillCard
                    key={resource.id}
                    resource={resource}
                    iconUrl={iconUrls[resource.id]}
                    onOpen={() => setSelectedSkillId(resource.id)}
                    onDelete={() => gridProps.onDelete(resource)}
                  />
                ))}
              </div>
            )}
          </ScrollArea>
        </>
      )}

      {selectedSkill && (
        <SkillCatalogDetailDialog
          name={selectedSkill.name}
          avatar={{ name: selectedSkill.name, colorKey: selectedSkill.id, iconUrl: iconUrls[selectedSkill.id] }}
          description={selectedSkill.description}
          version={selectedSkill.raw.version}
          fields={[[t('marketplace.author'), selectedSkill.raw.author]]}
          installed
          installing={false}
          onClose={() => setSelectedSkillId(null)}
        />
      )}
      {showDialogs ? <SkillCatalogDialogs controller={controller} /> : null}
    </div>
  )
}

function SkillCard({
  resource,
  iconUrl,
  onOpen,
  onDelete
}: {
  resource: SkillResource
  iconUrl?: string
  onOpen: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const isBuiltin = resource.raw.source === 'builtin'
  // [enterprise] copy 模式保留 sourceUrl 标记，同时兼容旧 source='org' 数据。
  const isOrg = isOrgSkill(resource.raw.source, resource.raw.sourceUrl)

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    onOpen()
  }

  return (
    <div
      role="listitem"
      tabIndex={0}
      aria-label={resource.name}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      className={cn(catalogPreviewCardClass, 'cursor-pointer focus-visible:outline-2 focus-visible:outline-ring')}>
      <CatalogCardContent
        discovery
        avatar={{ name: resource.name, colorKey: resource.id, iconUrl }}
        description={resource.description}
        metadata={
          (isBuiltin || isOrg) && (
            <div className="mt-0.5 flex flex-wrap gap-1">
              {isBuiltin && (
                <Badge
                  variant="secondary"
                  className="shrink-0 border-0 px-1.5 py-px font-normal text-[10px] text-foreground-tertiary">
                  {t('workspace.skillsConnectors.sources.builtin')}
                </Badge>
              )}
              {isOrg && (
                <Badge
                  variant="secondary"
                  className="shrink-0 border-0 bg-primary/10 px-1.5 py-px font-normal text-[10px] text-primary">
                  {t('workspace.skillsConnectors.sources.org')}
                </Badge>
              )}
            </div>
          )
        }
        actions={
          <div className="flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('library.action.uninstall')}
              onClick={onDelete}
              className="text-muted-foreground opacity-0 hover:bg-error-subtle hover:text-error-subtle-foreground focus-visible:opacity-100 group-hover:opacity-100">
              <Trash2 className="size-3.5" />
            </Button>
            <SkillGlobalToggle resource={resource} />
          </div>
        }
      />
    </div>
  )
}

function SkillGridLoading() {
  return (
    <div className={catalogPreviewGridClass} data-testid="skill-grid-loading">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className={catalogPreviewCardClass}>
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-8 shrink-0 rounded-lg" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <div className="mt-3 space-y-2.5">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  )
}
