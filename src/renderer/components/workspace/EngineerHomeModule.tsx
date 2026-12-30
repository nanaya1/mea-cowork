import {
  Boxes,
  CalendarClock,
  Clock3,
  ChevronRight,
  DraftingCompass,
  Plus,
  ScanLine,
  UsersRound,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { cn } from '@cherrystudio/ui/lib/utils'
import { getCatalogAvatarStyle } from '@renderer/components/resourceCatalog/CatalogCard'

export type HomeEngineer = {
  key: string
  name: string
  description?: string
  version?: string
  updatedAt?: string
  createdAt?: string
  recruitCount?: number
  avatarKey: string
  agentId?: string
  officialId?: number
  isEnabled: boolean
  isAvailable?: boolean
}

const engineerIcons: Record<string, LucideIcon> = {
  assembly: Boxes,
  equipment: Wrench,
  maintenance: Wrench,
  quality: ScanLine,
  schedule: CalendarClock,
  design: DraftingCompass
}

function getEngineerIcon(engineer: Pick<HomeEngineer, 'avatarKey' | 'name'>): LucideIcon {
  const key = `${engineer.avatarKey} ${engineer.name}`.toLocaleLowerCase()
  if (key.includes('quality') || key.includes('质量')) return ScanLine
  if (key.includes('schedule') || key.includes('排产')) return CalendarClock
  if (key.includes('equipment') || key.includes('maintenance') || key.includes('设备') || key.includes('运维')) {
    return Wrench
  }
  if (key.includes('design') || key.includes('设计')) return DraftingCompass
  return engineerIcons[engineer.avatarKey.toLocaleLowerCase()] ?? Boxes
}

function EngineerAvatar({ engineer, className }: { engineer: HomeEngineer; className?: string }) {
  const Icon = getEngineerIcon(engineer)
  const { backgroundColor, color } = getCatalogAvatarStyle(engineer.avatarKey)
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center overflow-hidden rounded-lg', className)}
      style={{ backgroundColor, color }}>
      <Icon className="size-[18px]" strokeWidth={1.8} />
    </span>
  )
}

type EngineerHomeModuleProps = {
  mode: 'recommended' | 'common'
  engineers: HomeEngineer[]
  loading?: boolean
  busyKey?: string | null
  onActivate: (engineer: HomeEngineer) => void
  onOpenDetail?: (engineer: HomeEngineer) => void
  onBrowseAll: () => void
  className?: string
}

export function EngineerHomeModule({
  mode,
  engineers,
  loading = false,
  busyKey,
  onActivate,
  onOpenDetail,
  onBrowseAll,
  className
}: EngineerHomeModuleProps) {
  const { t } = useTranslation()
  if (!loading && engineers.length === 0) return null

  const isRecommended = mode === 'recommended'
  const isSingleCommon = !isRecommended && engineers.length === 1
  const formatDate = (value?: string) => value?.slice(0, 10) || '—'
  return (
    <section
      className={cn(
        'w-full space-y-2 px-px',
        isSingleCommon && '@[520px]/home:flex @[520px]/home:items-center @[520px]/home:gap-5 @[520px]/home:space-y-0',
        className
      )}
      aria-labelledby="home-engineer-module-title">
      <div className={cn('flex items-center justify-between gap-3', isSingleCommon && '@[520px]/home:contents')}>
        <div className={cn('flex min-w-0 items-center gap-2', isSingleCommon && '@[520px]/home:order-1')}>
          <h3 id="home-engineer-module-title" className="font-semibold text-muted-foreground text-[14px] leading-5">
            {t(isRecommended ? 'workspace.resources.engineerRecommended' : 'workspace.resources.engineerCommon')}
          </h3>
          {isRecommended ? (
            <span className="hidden shrink-0 text-muted-foreground text-[12px] leading-5 @[440px]/home:inline">
              {t('workspace.resources.engineerRecommendedHint')}
            </span>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            'h-auto shrink-0 gap-1 px-0 pl-1 text-[13px] text-primary leading-5 hover:text-primary',
            isSingleCommon && '@[520px]/home:order-3 @[520px]/home:ml-auto'
          )}
          onClick={onBrowseAll}>
          {t(isRecommended ? 'workspace.resources.engineerBrowseAll' : 'workspace.resources.engineerViewAll')}
          <ChevronRight className="size-4" />
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 @[440px]/home:grid-cols-2 @[700px]/home:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="h-32 animate-pulse rounded-2xl bg-muted/50" />
          ))}
        </div>
      ) : isRecommended ? (
        <div className="grid grid-cols-1 gap-4 @[440px]/home:grid-cols-2 @[700px]/home:grid-cols-3">
          {engineers.map((engineer) => {
            const isRecruited = Boolean(engineer.agentId)
            const label = !isRecruited
              ? t('workspace.resources.engineerRecruit')
              : engineer.isAvailable === false
                ? t('workspace.resources.engineerViewStatus', { defaultValue: '查看状态' })
                : engineer.isEnabled
                  ? t('workspace.resources.engineerUse')
                  : t('workspace.resources.engineerEnable')
            return (
              <article
                key={engineer.key}
                role={onOpenDetail ? 'button' : undefined}
                tabIndex={onOpenDetail ? 0 : undefined}
                aria-label={
                  onOpenDetail
                    ? `${t('workspace.resources.engineerDetail', { defaultValue: '查看工程师详情' })}: ${engineer.name}`
                    : undefined
                }
                onClick={() => onOpenDetail?.(engineer)}
                onKeyDown={(event) => {
                  if (!onOpenDetail || (event.key !== 'Enter' && event.key !== ' ')) return
                  event.preventDefault()
                  onOpenDetail(engineer)
                }}
                className="flex min-w-0 cursor-pointer flex-col gap-2.5 rounded-[14px] border border-border-subtle bg-background p-[14px_15px_13px] transition-colors hover:border-primary/40">
                <div className="flex min-w-0 items-start gap-2.5">
                  <EngineerAvatar engineer={engineer} className="size-9 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <p className="min-w-0 flex-1 truncate font-semibold text-[14px]">{engineer.name}</p>
                      {engineer.version ? (
                        <span className="shrink-0 text-muted-foreground text-xs">v{engineer.version}</span>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={!isRecruited ? 'outline' : 'secondary'}
                    className="h-7 shrink-0 rounded-lg px-2 text-xs"
                    disabled={busyKey === engineer.key}
                    onClick={(event) => {
                      event.stopPropagation()
                      engineer.isAvailable === false && onOpenDetail ? onOpenDetail(engineer) : onActivate(engineer)
                    }}>
                    {!isRecruited ? <Plus className="size-3.5" /> : null}
                    {label}
                  </Button>
                </div>
                <p className="line-clamp-2 min-h-10 text-[12.5px] text-muted-foreground leading-[1.6]">
                  {engineer.description || t('library.skill_detail.no_description')}
                </p>
                <div className="mt-auto flex items-center justify-between gap-2 border-border-subtle border-t pt-2 text-muted-foreground text-[11.5px]">
                  <span className="inline-flex min-w-0 items-center gap-1 truncate">
                    <Clock3 className="size-3.5 shrink-0" />
                    {t('workspace.resources.engineerUpdatedAt', { date: formatDate(engineer.updatedAt) })}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <UsersRound className="size-3.5" />
                    {engineer.recruitCount ?? 0} {t('workspace.resources.engineerRecruitCount')}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div
          className={cn(
            'grid grid-cols-1 gap-3 @[440px]/home:grid-cols-2 @[700px]/home:grid-cols-3',
            isSingleCommon && '@[520px]/home:order-2 @[520px]/home:flex @[520px]/home:max-w-[55%]'
          )}>
          {engineers.map((engineer) => (
            <article
              key={engineer.key}
              role={onOpenDetail ? 'button' : undefined}
              tabIndex={onOpenDetail ? 0 : undefined}
              aria-label={
                onOpenDetail
                  ? `${t('workspace.resources.engineerDetail', { defaultValue: '查看工程师详情' })}: ${engineer.name}`
                  : undefined
              }
              onClick={() => onOpenDetail?.(engineer)}
              onKeyDown={(event) => {
                if (!onOpenDetail || (event.key !== 'Enter' && event.key !== ' ')) return
                event.preventDefault()
                onOpenDetail(engineer)
              }}
              className={cn(
                'flex min-w-0 items-center gap-2.5 rounded-[13px] border border-border-subtle bg-background p-[13px] transition-colors hover:border-primary/40 hover:bg-primary/5',
                isSingleCommon && '@[520px]/home:gap-2.5 @[520px]/home:px-[9px] @[520px]/home:py-[7px]'
              )}>
              <EngineerAvatar
                engineer={engineer}
                className={cn('size-[31px] rounded-[8px]', isSingleCommon && '@[520px]/home:size-[26px]')}
              />
              <p className="min-w-0 flex-1 truncate text-foreground text-[14px]">{engineer.name}</p>
              <Button
                size="sm"
                variant="ghost"
                className={cn(
                  'h-[29px] shrink-0 rounded-[7px] border-0 bg-primary/10 px-[11px] text-primary text-xs hover:bg-primary hover:text-primary-foreground',
                  isSingleCommon && '@[520px]/home:ml-2 @[520px]/home:h-[26px] @[520px]/home:min-h-[26px]'
                )}
                disabled={busyKey === engineer.key}
                onClick={(event) => {
                  event.stopPropagation()
                  onActivate(engineer)
                }}>
                {t('workspace.resources.engineerUse')}
              </Button>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
