import { Bot, Import, Trash2 } from 'lucide-react'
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
import { useSkillHubIcons } from '@renderer/hooks/useSkillHubDescriptions'
import type { useResourceCatalogController } from '@renderer/hooks/resourceCatalog'
import { ipcApi } from '@renderer/ipc'
import type { ResourceItem } from '@renderer/types/resourceCatalog'
import { parseSkillHubSource } from '@shared/skillVersion'

import { catalogCardClass, CatalogCardContent, catalogGridClass } from '../CatalogCard'
import { CatalogTryButton } from '../CatalogCardAction'
import { CatalogAddButton, CatalogHeaderSearch } from '../CatalogHeaderControls'
import {
  InstalledResourceFilters,
  type InstalledResourceFilter,
  matchesInstalledFilter
} from '../InstalledResourceFilters'
import type { OrgSkillCatalogData } from './OrgSkillCatalogView'
import { SkillGlobalToggle } from './ResourceCards'
import { OrgSkillDetailDialog, SkillCatalogDetailDialog } from './SkillCatalogDetailDialog'
import { useSkillHubDetail } from './useSkillHubDetail'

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

export { getCatalogInitial as getSkillInitial } from '../CatalogCard'

export function SkillCatalogHeaderActions({
  controller,
  showSearch = true
}: {
  controller: SkillController
  showSearch?: boolean
}) {
  const { t } = useTranslation()
  const { gridProps } = controller

  return (
    <div className="flex min-w-0 items-center gap-2">
      {showSearch ? (
        <CatalogHeaderSearch
          value={gridProps.search}
          onValueChange={gridProps.onSearchChange}
          placeholder={t('workspace.resources.searchSkills')}
        />
      ) : null}
      {/* [enterprise] 组织技能入口已迁移至技能首页「组织」二级 tab，顶层按钮停用（原块注释保留，回滚即取消注释） */}
      {/* {gridProps.onOpenOrgSkills ? (
        <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={gridProps.onOpenOrgSkills}>
          <Building2 className="size-3.5" />
          <span>{t('library.skill_add.org_skills')}</span>
        </Button>
      ) : null} */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <CatalogAddButton>{t('library.skill_add.add')}</CatalogAddButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          {gridProps.onCreateSkillWithAgent ? (
            <DropdownMenuItem onSelect={gridProps.onCreateSkillWithAgent} className="gap-2">
              <Bot className="size-3.5" />
              <span>{t('library.skill_add.create_with_task')}</span>
            </DropdownMenuItem>
          ) : null}
          {/* [enterprise] 组织技能已提升为顶层按钮，下拉不再包含该项 */}
          <DropdownMenuItem onSelect={() => gridProps.onCreate('skill')} className="gap-2">
            <Import className="size-3.5" />
            <span>{t('library.skill_add.local_import')}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
  catalog,
  secondary = false,
  showDialogs = true
}: {
  controller: SkillController
  catalog?: Pick<OrgSkillCatalogData, 'skills' | 'installedSlugs'>
  secondary?: boolean
  showDialogs?: boolean
}) {
  const { t } = useTranslation()
  const { resourceError, refetch, gridProps } = controller
  const [selected, setSelected] = useState<SkillResource | null>(null)
  const sourceUrl = selected?.raw.sourceUrl
  const source = parseSkillHubSource(sourceUrl)
  const orgSkill =
    selected &&
    catalog?.skills.find(({ resourceId, slug }) =>
      resourceId
        ? catalog.installedSlugs.has(resourceId) &&
          sourceUrl?.startsWith('cowork-resource:skill:') &&
          sourceUrl.endsWith(`:${resourceId}`)
        : sourceUrl === `org-skill:${slug}`
    )
  const detail = useSkillHubDetail(source?.id, source?.version)
  const [installedFilter, setInstalledFilter] = useState<InstalledResourceFilter>('all')
  const [sourceFilter, setSourceFilter] = useState<SkillSourceFilter>('all')
  const [iconUrls, setIconUrls] = useState<Record<string, string>>({})
  const resources = gridProps.resources.filter((resource): resource is SkillResource => resource.type === 'skill')
  const skillHubIcons = useSkillHubIcons(resources.map((resource) => resource.raw))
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

  const visibleResources = resources.filter(({ raw }) =>
    secondary
      ? matchesInstalledFilter(installedFilter, raw.isGlobalEnabled, raw.source === 'builtin')
      : sourceFilter === 'all' || getSkillSourceFilter(raw.source, raw.sourceUrl) === sourceFilter
  )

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
          {secondary ? (
            <div className="shrink-0 px-6 pb-4">
              <InstalledResourceFilters value={installedFilter} onChange={setInstalledFilter} />
            </div>
          ) : (
            <div className="shrink-0 px-6 pt-7 pb-4">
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
            </div>
          )}

          <ScrollArea className="@container/catalog min-h-0 flex-1" contentProps={{ className: 'px-6 pb-6' }}>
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
              <div className={catalogGridClass} role="list">
                {visibleResources.map((resource) => (
                  <SkillCard
                    key={resource.id}
                    resource={resource}
                    iconUrl={iconUrls[resource.id] ?? skillHubIcons[resource.id]}
                    onOpen={() => setSelected(resource)}
                    onDelete={() => gridProps.onDelete(resource)}
                  />
                ))}
              </div>
            )}
          </ScrollArea>
        </>
      )}

      {orgSkill && selected ? (
        <OrgSkillDetailDialog
          skill={orgSkill}
          installedVersion={orgSkill.installedVersion ?? selected.raw.version}
          installed
          installing={false}
          onClose={() => setSelected(null)}
        />
      ) : (
        selected && (
          <SkillCatalogDetailDialog
            name={detail.item?.name ?? selected.name}
            avatar={{
              name: detail.item?.name ?? selected.name,
              colorKey: source?.id ?? selected.id,
              iconUrl: detail.item?.iconUrl ?? iconUrls[selected.id]
            }}
            description={detail.item?.description ?? selected.description}
            version={source?.version ?? selected.raw.version}
            {...detail.dialogProps({ author: selected.raw.author })}
            installed
            installing={false}
            onClose={() => setSelected(null)}
          />
        )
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
  const isSystem = resource.raw.source === 'system'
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
      className={`${catalogCardClass} cursor-pointer focus-visible:outline-ring`}>
      <CatalogCardContent
        avatar={{ name: resource.name, colorKey: resource.id, iconUrl }}
        description={resource.description}
        metadata={
          isBuiltin || isSystem || isOrg ? (
            <div className="mt-1 flex gap-1">
              {isBuiltin ? (
                <Badge
                  variant="secondary"
                  className="rounded border-0 bg-muted px-2 font-normal text-muted-foreground text-xs">
                  {t('workspace.skillsConnectors.sources.builtin')}
                </Badge>
              ) : null}
              {isSystem ? (
                <Badge
                  variant="secondary"
                  className="rounded border-0 bg-muted px-2 font-normal text-muted-foreground text-xs">
                  {t('workspace.skillsConnectors.sources.system')}
                </Badge>
              ) : null}
              {/* [enterprise] 组织技能来源徽章 */}
              {isOrg ? (
                <Badge
                  variant="secondary"
                  className="rounded border-0 bg-muted px-2 font-normal text-muted-foreground text-xs">
                  {t('workspace.skillsConnectors.sources.org')}
                </Badge>
              ) : null}
            </div>
          ) : null
        }
        actions={
          <div className="flex shrink-0 items-center gap-2 self-start" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center gap-1">
              {!isBuiltin ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('library.action.uninstall')}
                  onClick={onDelete}
                  className="text-muted-foreground opacity-0 hover:bg-error-subtle hover:text-error-subtle-foreground focus-visible:opacity-100 group-hover:opacity-100">
                  <Trash2 className="size-4" strokeWidth={2} />
                </Button>
              ) : null}
              {resource.raw.isGlobalEnabled && <CatalogTryButton target={{ skillId: resource.raw.id }} />}
            </div>
            <SkillGlobalToggle resource={resource} />
          </div>
        }
      />
    </div>
  )
}

function SkillGridLoading() {
  return (
    <div className={catalogGridClass} data-testid="skill-grid-loading">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="rounded-2xl border border-border-subtle bg-card p-4">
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
