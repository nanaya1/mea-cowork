import type { TFunction } from 'i18next'
import {
  AlarmClock,
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  CircleArrowUp,
  ClipboardList,
  ListChecks,
  MessageCircle,
  Settings
} from 'lucide-react'
import { createContext, lazy, Suspense, use, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, ScrollArea } from '@cherrystudio/ui'
import { useDataChange, useInfiniteFlatItems, useInfiniteQuery, useMutation, useQuery } from '@data/hooks/useDataApi'
import { loggerService } from '@logger'
import { navigateActiveTab, useTabs } from '@renderer/hooks/tab'
import { useAppUpdateState } from '@renderer/hooks/useAppUpdateState'
import { ipcApi, useIpcOn } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import type { NotificationRecord } from '@shared/data/types/notification'

import NotificationAnnouncement from './NotificationAnnouncement'
import { notificationCategoryIcons, notificationPreview } from './notificationPresentation'
import { useNotificationTaskIdentity } from './NotificationTaskIdentity'

const logger = loggerService.withContext('NotificationCenter')
const ReleaseNotes = lazy(() => import('./ReleaseNotes').then((module) => ({ default: module.ReleaseNotes })))
const NotificationCenterContext = createContext<{
  unreadCount: number
  open: () => void
} | null>(null)

function notificationType({ target, kind, category }: NotificationRecord, t: TFunction) {
  if (kind === 'queue-completion') return [ListChecks, t('notification.center.queue')] as const
  switch (target?.kind) {
    case 'scheduled-task':
      return [AlarmClock, t('settings.scheduledTasks.title')] as const
    case 'conversation':
      return target.conversationType === 'agent'
        ? ([ClipboardList, t('agent.session.group.tasks')] as const)
        : ([MessageCircle, t('agent.session.group.conversation')] as const)
    case 'release':
      return [CircleArrowUp, t('notification.center.release')] as const
    case 'announcement':
      return [notificationCategoryIcons.official, t('notification.center.announcement')] as const
    case 'knowledge':
      return [BookOpen, t('common.knowledge_base')] as const
    case 'settings':
      if (target.tab !== 'usage') return [Settings, t('common.settings')] as const
      return [notificationCategoryIcons.usage, t('notification.center.usage')] as const
    default:
      return [
        notificationCategoryIcons[category],
        {
          official: t('notification.center.official'),
          system: t('notification.center.system'),
          usage: t('notification.center.usage')
        }[category]
      ] as const
  }
}

function NotificationItem({
  record,
  initiallyExpanded = false,
  onExpandRead,
  onDismiss
}: {
  record: NotificationRecord
  initiallyExpanded?: boolean
  onExpandRead?: (id: string) => void
  onDismiss: () => void
}) {
  const { t, i18n } = useTranslation()
  const unread = record.readAt === null
  const unreadDescriptionId = useId()
  const [expanded, setExpanded] = useState(initiallyExpanded)
  const [activating, setActivating] = useState(false)
  const { appUpdateState, checkForUpdate } = useAppUpdateState(async (releaseInfo) => {
    const { default: UpdateDialogPopup } = await import('./UpdateDialogPopup')
    return UpdateDialogPopup.show({ releaseInfo })
  })
  const { trigger: markRead } = useMutation('PATCH', '/notifications/:id', {
    refresh: ['/notifications', '/notifications/unread-count']
  })
  const { trigger: dismiss, isLoading: dismissing } = useMutation('DELETE', `/notifications/${record.id}`, {
    refresh: ['/notifications', '/notifications/unread-count']
  })
  const release = record.target?.kind === 'release' ? record.target : null
  const announcement = record.target?.kind === 'announcement' ? record.target : null
  const announcementUrl = announcement?.url
  const expandable = !!(release || announcement)
  const [Icon, type] = notificationType(record, t)
  const identity = useNotificationTaskIdentity(record)
  const scheduled = record.target?.kind === 'scheduled-task'
  const task =
    scheduled ||
    (record.target?.kind === 'conversation' &&
      (record.kind === 'task-completion' || record.kind === 'queue-completion' || !!record.target.result))
  const resultStatus = record.target?.result?.status ?? 'succeeded'
  const replyPreview =
    (record.target?.kind === 'conversation' ? record.target.replyPreview : undefined) ??
    (record.kind === 'task-completion' || record.kind === 'queue-completion'
      ? record.message.split('\n').slice(1).join('\n').trim()
      : record.message.trim())
  const showReplyPreview =
    task && record.target?.kind === 'conversation' && resultStatus === 'succeeded' && !!replyPreview
  const resultLabels = {
    succeeded: t('notification.center.result.succeeded'),
    failed: t('notification.center.result.failed'),
    cancelled: t('notification.center.result.cancelled'),
    interrupted: t('notification.center.result.interrupted')
  }
  const created = new Date(record.createdAt)
  const timeLabel = created.toLocaleTimeString(i18n.language, { timeStyle: 'short' })
  const title = task ? identity.name : record.title
  const status = task && !showReplyPreview && (
    <span
      className={`shrink-0 ${resultStatus === 'failed' || resultStatus === 'interrupted' ? 'text-error' : 'text-muted-foreground'}`}>
      {resultLabels[resultStatus]}
    </span>
  )
  const summary = scheduled ? (
    <span className="flex min-w-0 items-center gap-1.5">
      {identity.schedule && (
        <>
          <span className="truncate" title={identity.schedule}>
            {identity.schedule}
          </span>
          <span aria-hidden className="shrink-0">
            ·
          </span>
        </>
      )}
      {status}
    </span>
  ) : task ? (
    showReplyPreview ? (
      notificationPreview(replyPreview)
    ) : null
  ) : announcement ? (
    <NotificationAnnouncement id={record.id} announcement={announcement} expanded={expanded} />
  ) : (
    notificationPreview(record.message)
  )
  const canUpdate = release && appUpdateState.available && appUpdateState.info?.version === release.version

  const activate = async () => {
    setActivating(true)
    try {
      if (expandable) {
        if (unread) await markRead({ params: { id: record.id }, body: { read: true } })
        if (!expanded && onExpandRead) onExpandRead(record.id)
        else setExpanded(!expanded)
      } else {
        await ipcApi.request('notification.activate', { id: record.id })
      }
    } catch (error) {
      logger.error('Failed to activate notification', error as Error)
      toast.error(t('notification.center.activation_failed'))
    } finally {
      setActivating(false)
    }
  }

  return (
    <div data-requested={initiallyExpanded} className="group">
      <div className="relative rounded-lg hover:bg-accent focus-within:bg-accent">
        <Button
          variant="ghost"
          aria-label={task ? undefined : record.title}
          aria-describedby={unread ? unreadDescriptionId : undefined}
          aria-expanded={expandable ? expanded : undefined}
          className="flex h-auto w-full min-w-0 items-start justify-start gap-3 whitespace-normal px-2 py-4 text-left font-normal"
          disabled={activating}
          onClick={() => void activate()}>
          <Icon
            aria-hidden
            className={`lucide-custom mt-0.5 size-[17px] shrink-0 ${unread ? 'text-muted-foreground' : 'text-foreground-tertiary'}`}
          />
          <span className="min-w-0 flex-1">
            <span className="flex min-h-5 items-center gap-2 text-[13px]">
              <span className="max-w-[35%] shrink-0 truncate text-muted-foreground">{type}</span>
              <span aria-hidden className="text-foreground-tertiary">
                ·
              </span>
              <span
                title={title}
                className={`min-w-0 truncate text-[15px] ${unread ? 'font-semibold text-foreground' : 'font-normal text-muted-foreground'}`}>
                {title}
              </span>
              {!scheduled && status}
              {expandable && (
                <ChevronDown
                  aria-hidden
                  className={`size-3.5 shrink-0 text-muted-foreground ${expanded ? 'rotate-180' : ''}`}
                />
              )}
              {unread && (
                <span id={unreadDescriptionId} aria-hidden="true" className="sr-only">
                  {t('notification.center.unread')}
                </span>
              )}
            </span>
            {summary && (
              <span
                className={`mt-1 break-words text-[13px] leading-5 ${unread || expanded ? 'text-foreground/75' : 'text-muted-foreground'} ${announcement || scheduled ? 'block' : 'line-clamp-2'}`}>
                {summary}
              </span>
            )}
          </span>
          <time
            dateTime={created.toISOString()}
            aria-label={created.toLocaleString(i18n.language, { dateStyle: 'full', timeStyle: 'long' })}
            className="shrink-0 text-xs leading-5 text-muted-foreground tabular-nums group-hover:invisible group-focus-within:invisible">
            {timeLabel}
          </time>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="absolute right-1 top-3 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
          aria-label={t('notification.center.dismiss')}
          disabled={dismissing}
          onClick={() =>
            void dismiss()
              .then(onDismiss)
              .catch((error) => {
                logger.error('Failed to dismiss notification', error as Error)
                toast.error(t('notification.center.error'))
              })
          }>
          <Check className="lucide-custom size-4 text-foreground-tertiary" />
        </Button>
      </div>
      {expanded && (release || announcementUrl) && (
        <div className="space-y-3 pr-2 pb-4 pl-9">
          {release && (
            <Suspense fallback={<p className="text-sm text-muted-foreground">{t('common.loading')}</p>}>
              <ReleaseNotes content={release.releaseNotes} />
            </Suspense>
          )}
          {announcementUrl && (
            <Button
              variant="outline"
              onClick={() =>
                void ipcApi
                  .request('system.shell.open_website', announcementUrl)
                  .catch((error) => logger.error('Failed to open announcement link', error as Error))
              }>
              {t('common.open')}
            </Button>
          )}
          {canUpdate && appUpdateState.lastErrorKey && (
            <p role="alert" className="text-sm text-destructive">
              {t(appUpdateState.lastErrorKey)}
            </p>
          )}
          {canUpdate && (
            <div className="flex items-center gap-3">
              <Button
                size="sm"
                onClick={() => void checkForUpdate()}
                disabled={appUpdateState.checking || appUpdateState.downloading}>
                {appUpdateState.downloading
                  ? `${t('settings.about.downloading')} ${Math.round(appUpdateState.downloadProgress)}%`
                  : appUpdateState.downloaded
                    ? t('update.install')
                    : appUpdateState.lastErrorKey
                      ? t('common.retry')
                      : t('notification.center.update_now')}
              </Button>
              {appUpdateState.downloading && (
                <progress
                  className="h-2 w-32 max-w-full"
                  aria-label={t('settings.about.downloading')}
                  value={appUpdateState.downloadProgress}
                  max={100}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function NotificationList({
  unreadOnly,
  requestedId,
  onDismissRequested
}: {
  unreadOnly: boolean
  requestedId: string | null
  onDismissRequested: () => void
}) {
  const { t, i18n } = useTranslation()
  const center = use(NotificationCenterContext)
  const [today, setToday] = useState(() => new Date())
  useEffect(() => {
    const next = new Date(today)
    next.setHours(24, 0, 0, 0)
    const timeout = setTimeout(() => setToday(new Date()), next.getTime() - Date.now())
    return () => clearTimeout(timeout)
  }, [today])
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const { pages, hasNext, loadNext, isLoading, isRefreshing, error, refresh } = useInfiniteQuery('/notifications', {
    limit: 50,
    swrOptions: { revalidateOnMount: true },
    query: unreadOnly ? { filter: 'unread' } : undefined
  })
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = sentinel.current
    if (!node || !hasNext || isRefreshing || error) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect()
          loadNext()
        }
      },
      { root: node.closest('[data-slot="scroll-area-viewport"]'), rootMargin: '0px 0px 120px 0px' }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasNext, isRefreshing, error, loadNext, pages.length])
  const items = useInfiniteFlatItems(pages)
  const {
    data: requested,
    error: requestedError,
    refetch: refetchRequested
  } = useQuery('/notifications/:id', {
    params: { id: requestedId ?? '' },
    enabled: !!requestedId,
    swrOptions: { shouldRetryOnError: false }
  })
  useDataChange('/notifications', () => {
    void refresh()
    if (requestedId) void refetchRequested()
  })
  const requestedRecord = !requestedError && requestedId && requested?.id === requestedId ? requested : undefined
  const records = requestedRecord
    ? [...items.filter((item) => item.id !== requestedId), requestedRecord].sort(
        (a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id)
      )
    : items
  // Older main processes ignore the unread query until restarted.
  const visibleItems = unreadOnly ? records.filter((record) => record.readAt === null) : records
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (requestedRecord) listRef.current?.querySelector('[data-requested="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [requestedRecord])

  return (
    <>
      {requestedError && (
        <p role="status" className="p-3 text-sm text-muted-foreground">
          {t('notification.center.unavailable')}
        </p>
      )}
      {isLoading && (
        <p role="status" className="p-6 text-center text-sm text-muted-foreground">
          {t('common.loading')}
        </p>
      )}
      {!isLoading && !error && !hasNext && visibleItems.length === 0 && (
        <p className="p-8 text-center text-sm text-muted-foreground">
          {unreadOnly ? t('notification.center.empty_unread') : t('notification.center.empty')}
        </p>
      )}
      <ul ref={listRef} aria-label={t('notification.center.title')}>
        {visibleItems.map((record, index) => {
          const date = new Date(record.createdAt)
          const day = date.toDateString()
          const first = index === 0 || day !== new Date(visibleItems[index - 1].createdAt).toDateString()
          const label =
            day === today.toDateString()
              ? t('agent.session.group.today')
              : day === yesterday.toDateString()
                ? t('common.yesterday')
                : date.toLocaleDateString(i18n.language, { dateStyle: 'long' })
          return (
            <li key={record.id}>
              {first && (
                <h2 className="mx-2 mt-4 mb-1 flex items-center gap-3 text-xs font-medium text-muted-foreground after:h-px after:flex-1 after:bg-border-subtle">
                  {label}
                </h2>
              )}
              <NotificationItem
                key={`${record.id}:${requestedId === record.id}`}
                record={record}
                initiallyExpanded={requestedId === record.id}
                onExpandRead={unreadOnly ? center?.open : undefined}
                onDismiss={record.id === requestedId ? onDismissRequested : () => {}}
              />
            </li>
          )
        })}
      </ul>
      {error && (
        <div role="alert" className="space-y-2 p-4 text-sm text-muted-foreground">
          <p>{t('notification.center.error')}</p>
          <Button variant="outline" onClick={() => void refresh()}>
            {t('common.retry')}
          </Button>
        </div>
      )}
      {!hasNext && !error && visibleItems.length > 0 && pages.length > 1 && (
        <p className="py-3 text-center text-xs text-muted-foreground">{t('notification.center.end')}</p>
      )}
      {hasNext && !error && (
        <div ref={sentinel} role="status" className="min-h-10 py-2 text-center text-sm text-muted-foreground">
          {isRefreshing && t('common.loading')}
        </div>
      )}
    </>
  )
}

export function NotificationCenterButton() {
  const { t } = useTranslation()
  const unreadDescriptionId = useId()
  const center = use(NotificationCenterContext)
  if (!center) return null
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="relative size-7 shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      aria-label={t('settings.notification.title')}
      aria-describedby={center.unreadCount > 0 ? unreadDescriptionId : undefined}
      onClick={center.open}>
      <Bell size={15} strokeWidth={1.6} aria-hidden="true" />
      {center.unreadCount > 0 && (
        <span className="absolute right-1 top-1 size-1.5 rounded-full bg-destructive">
          <span id={unreadDescriptionId} className="sr-only" aria-hidden="true">
            {t('notification.center.unread')}
          </span>
        </span>
      )}
    </Button>
  )
}

export function NotificationCenterProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const tabs = useTabs()
  const { data: unread, refetch } = useQuery('/notifications/unread-count')
  useDataChange('/notifications/unread-count', () => {
    void refetch()
  })
  const open = (id?: string) => {
    const url = id ? `/app/notifications?id=${encodeURIComponent(id)}` : '/app/notifications'
    if (tabs.activeTab?.url === url) return
    const options = { title: t('notification.center.title') }
    if (tabs.activeTab?.url.startsWith('/settings')) {
      tabs.openTab(url, options)
      return
    }
    navigateActiveTab(tabs, url, options)
  }
  useIpcOn('notification.open', ({ id }) => open(id))
  return (
    <NotificationCenterContext value={{ unreadCount: unread?.count ?? 0, open: () => open() }}>
      {children}
    </NotificationCenterContext>
  )
}

export function NotificationCenterPage({
  requestedId = null,
  onDismissRequested
}: {
  requestedId?: string | null
  onDismissRequested: () => void
}) {
  const { t } = useTranslation()
  const center = use(NotificationCenterContext)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const { trigger: markAllRead, isLoading: markingAllRead } = useMutation('POST', '/notifications/read-all', {
    refresh: ['/notifications', '/notifications/unread-count']
  })
  return (
    <section className="mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-6 pt-5 pb-3">
        <h1 className="text-lg font-semibold">{t('notification.center.title')}</h1>
        <div className="mr-auto flex items-center gap-1">
          {[false, true].map((only) => (
            <Button
              key={String(only)}
              size="sm"
              variant="ghost"
              aria-pressed={only === unreadOnly}
              className="text-muted-foreground aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-foreground"
              onClick={() => setUnreadOnly(only)}>
              {only ? t('notification.center.unread') : t('common.all')}
              {only && <span className="tabular-nums">{center?.unreadCount ?? 0}</span>}
            </Button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="px-0"
          disabled={!center?.unreadCount}
          loading={markingAllRead}
          onClick={() =>
            void markAllRead().catch((error) => {
              logger.error('Failed to mark notifications read', error as Error)
              toast.error(t('notification.center.error'))
            })
          }>
          <CheckCheck aria-hidden className="size-4" /> {t('notification.center.mark_all_read')}
        </Button>
      </div>
      <ScrollArea key={String(unreadOnly)} contentProps={{ className: 'px-4' }} className="min-h-0 flex-1">
        <NotificationList
          unreadOnly={unreadOnly}
          requestedId={unreadOnly ? null : requestedId}
          onDismissRequested={onDismissRequested}
        />
      </ScrollArea>
    </section>
  )
}
