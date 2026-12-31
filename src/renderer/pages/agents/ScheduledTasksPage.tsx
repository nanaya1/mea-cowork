import { getRouteApi, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Clock3, Info, Menu, Plus } from 'lucide-react'
import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Button,
  Popover,
  PopoverTrigger,
  PopoverContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip
} from '@cherrystudio/ui'
import NavbarIcon from '@renderer/components/NavbarIcon'
import { catalogGridClass } from '@renderer/components/resourceCatalog/CatalogCard'
import {
  catalogSecondaryListClass,
  secondaryTabClassName
} from '@renderer/components/resourceCatalog/CatalogHeaderControls'
import { getTriggerSummary } from '@renderer/components/ScheduledTask/scheduleForm'
import { formatTaskCardTime, TaskRunSummaryLine } from '@renderer/components/ScheduledTask/TaskRunSummaryLine'
import { useQuery } from '@renderer/data/hooks/useDataApi'
import { useTaskConversation } from '@renderer/hooks/agent/useTaskConversation'
import { TASKS_PAGE_LIMIT, useAllTasks, useCreateTask, useTask } from '@renderer/hooks/agent/useTasks'
import { useCurrentTabId, useIsActiveTab } from '@renderer/hooks/tab'
import { useConversationLocateRequest } from '@renderer/hooks/useConversationLocateRequest'
import { useReadConversationNotifications } from '@renderer/hooks/useReadConversationNotifications'
import type { AppRouter } from '@renderer/types/router'
import { redactSecretText, redactSecretTokens } from '@shared/utils/redaction'

import AgentChat from './AgentChat'
import { ScheduledTaskActions, ScheduledTaskGroup } from './components/ScheduledTaskSidebar'
import { useAgentConversationBootstrap } from './useAgentConversationBootstrap'

const SelectableTaskFormDialog = lazy(() =>
  import('@renderer/components/ScheduledTask/SelectableTaskFormDialog').then((module) => ({
    default: module.SelectableTaskFormDialog
  }))
)
const routeApi = getRouteApi('/app/scheduled-tasks')

export default function ScheduledTasksPage() {
  const { t } = useTranslation()
  const { taskId, runId, notificationId } = routeApi.useSearch<AppRouter>()
  const navigate = useNavigate()
  const active = useAllTasks('active')
  const paused = useAllTasks(['paused', 'missed'])
  const completed = useAllTasks('completed')
  const { task, error: taskError, isLoading: taskLoading, refetch: refreshTask } = useTask(taskId ?? null)
  const selectedTask = task?.id === taskId && !taskError ? task : null
  const { data: notification, error: notificationError } = useQuery('/notifications/:id', {
    params: { id: notificationId ?? '' },
    enabled: !!notificationId,
    swrOptions: { shouldRetryOnError: false }
  })
  const conversation = useTaskConversation(selectedTask, runId)
  const isActiveTab = useIsActiveTab()
  const selectedRunId = conversation.result?.runId
  useReadConversationNotifications(
    isActiveTab && selectedTask && selectedRunId ? { taskId: selectedTask.id, runId: selectedRunId } : undefined
  )
  const bootstrap = useAgentConversationBootstrap({
    session: conversation.session,
    sessionLoading: conversation.sessionLoading,
    sessionSource: conversation.session ? 'query' : 'none'
  })
  const currentTabId = useCurrentTabId()
  const { locateMessageId, locateToEnd, clearLocate } = useConversationLocateRequest({
    navigationTabId: currentTabId ?? undefined,
    activeConversationId: conversation.result?.session?.id,
    visibleConversationId: bootstrap.session?.id
  })
  // MEA:scheduled-task-notification-route The catalog replaces the toggleable task pane.
  // const [paneOpen, setPaneOpen] = usePreference('topic.tab.show')
  // const shell = useConversationShellPaneState({ persistedPaneOpen: paneOpen, setPersistedPaneOpen: setPaneOpen })
  // useCommandHandler('app.sidebar.toggle', shell.toggleShellPane, { enabled: isActiveTab })
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  // Keep the lazy form mounted after first use so Dialog can finish its exit animation.
  const [createOpen, setCreateOpen] = useState<boolean>()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const { createTask } = useCreateTask()
  const ids = useMemo(
    () => [...new Set([...active.tasks, ...paused.tasks, ...completed.tasks].map((item) => item.agentId))].sort(),
    [active.tasks, paused.tasks, completed.tasks]
  )
  const { data: owners } = useQuery('/agents', { query: { ids, limit: 3 * TASKS_PAGE_LIMIT }, enabled: ids.length > 0 })
  const names = useMemo(() => new Map(owners?.items.map((agent) => [agent.id, agent.name])), [owners])
  const {
    data: availableAgents,
    isLoading: agentsLoading,
    error: agentsError,
    refetch: refreshAgents
  } = useQuery('/agents', {
    query: { limit: 500 },
    enabled: createOpen === true
  })
  const selectTask = (id: string) => {
    void navigate({ to: '/app/scheduled-tasks', search: { taskId: id }, replace: true })
  }
  const selectRun = (id: string) => {
    if (taskId) void navigate({ to: '/app/scheduled-tasks', search: { taskId, runId: id }, replace: true })
  }
  const handleTaskDeleted = async (id: string) => {
    if (taskId === id) await navigate({ to: '/app/scheduled-tasks', search: {}, replace: true })
  }
  const backToTasks = () => {
    void navigate({ to: '/app/scheduled-tasks', search: {}, replace: true })
  }
  const changeCreateOpen = (open: boolean) => {
    setCreateOpen(open)
    if (!open) requestAnimationFrame(() => triggerRef.current?.focus())
  }
  const groups = [
    { status: 'active', source: active, label: t('agent.tasks.status.active') },
    { status: 'paused', source: paused, label: t('agent.tasks.pause') },
    { status: 'completed', source: completed, label: t('agent.tasks.status.completed') }
  ] as const
  const visibleGroups = groups.filter(({ status, source }) =>
    filter === 'all' ? source.isLoading || source.error || source.total > 0 : filter === status
  )
  const catalog = (
    <Tabs value={filter} onValueChange={setFilter} className="flex min-h-0 flex-1 flex-col gap-3 bg-background">
      <header className="flex shrink-0 items-center justify-between gap-3 px-6 pt-4">
        <h2 className="text-xl font-semibold">{t('settings.scheduledTasks.title')}</h2>
        <Button className="h-8" ref={triggerRef} onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" />
          {t('scheduledTasks.add')}
        </Button>
      </header>
      <TabsList className={`${catalogSecondaryListClass} px-6`} aria-label={t('settings.scheduledTasks.title')}>
        <TabsTrigger
          value="all"
          className={secondaryTabClassName}
          title={`${t('common.all')} · ${active.total + paused.total + completed.total}`}>
          {t('common.all')}
        </TabsTrigger>
        {groups.map(({ status, source, label }) => (
          <TabsTrigger
            key={status}
            value={status}
            className={secondaryTabClassName}
            title={`${label} · ${source.total}`}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent key={filter} value={filter} className="min-h-0 overflow-y-auto px-6 pt-1 pb-6">
        <div className={catalogGridClass}>
          {visibleGroups.map(({ status, source }) => (
            <ScheduledTaskGroup
              key={status}
              status={status}
              source={source}
              agents={names}
              onSelect={selectTask}
              onDeleted={handleTaskDeleted}
            />
          ))}
          {!visibleGroups.length && (
            <p className="col-span-full py-10 text-center text-sm text-muted-foreground">
              {t('settings.scheduledTasks.noTasksTitle')}
            </p>
          )}
        </div>
      </TabsContent>
    </Tabs>
  )
  const selectedRun = conversation.result?.selectedRun
  // The latest run can fail before creating a session, leaving an older conversation visible.
  const run = runId ? selectedRun : (conversation.result?.logs[0] ?? selectedRun)
  const matchingResult =
    selectedTask &&
    notificationId &&
    notification?.id === notificationId &&
    !notificationError &&
    notification.target?.kind === 'scheduled-task' &&
    notification.target.taskId === selectedTask.id &&
    (!notification.target.runId || notification.target.runId === (runId ?? run?.id))
      ? notification.target.result
      : undefined
  const status = runId
    ? (selectedRun?.status ?? matchingResult?.status)
    : (selectedTask?.runSummary?.status ?? run?.status)
  const failure =
    status === 'failed'
      ? (run?.status === 'failed' ? run.error?.trim() : undefined) || matchingResult?.errorSummary?.trim()
      : undefined
  const hint = failure ? redactSecretTokens(redactSecretText(failure)) : undefined
  const storedError = hint ?? (selectedRun?.error ? redactSecretTokens(redactSecretText(selectedRun.error)) : undefined)
  const runLabel =
    selectedRun &&
    t(
      (
        {
          pending: 'agent.tasks.runSummary.queued',
          delayed: 'agent.tasks.runSummary.queued',
          completed: 'agent.tasks.logs.completed',
          failed: 'agent.tasks.logs.failed',
          cancelled: 'agent.tasks.logs.cancelled',
          running: 'agent.tasks.logs.running'
        } as const
      )[selectedRun.status]
    )
  const agentName = selectedTask && names.get(selectedTask.agentId)
  const taskHeader = (
    <header className="flex min-h-12 shrink-0 items-center gap-2 border-b border-border px-4 py-2">
      <div className="flex shrink-0 items-center gap-0.5 [-webkit-app-region:no-drag]">
        <Button
          variant="ghost"
          size="sm"
          className="px-2 text-sm text-muted-foreground"
          aria-label={t('common.back')}
          onClick={backToTasks}>
          <ArrowLeft className="size-4" />
          {t('settings.scheduledTasks.title')}
        </Button>
        <Popover open={switcherOpen} onOpenChange={setSwitcherOpen}>
          <PopoverTrigger asChild>
            <NavbarIcon tone="conversation" aria-label={t('settings.scheduledTasks.title')}>
              <Menu />
            </NavbarIcon>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={8}
            aria-label={t('settings.scheduledTasks.title')}
            className="flex max-h-[min(70vh,var(--radix-popover-content-available-height))] w-88 max-w-[90vw] flex-col gap-3 rounded-xl p-3">
            <h2 className="px-1 text-base font-semibold">{t('settings.scheduledTasks.title')}</h2>
            <div className="min-h-0 space-y-2 overflow-y-auto">
              {groups.map(({ status, source }) => (
                <ScheduledTaskGroup
                  key={status}
                  status={status}
                  source={source}
                  currentTaskId={taskId}
                  agents={names}
                  onSelect={(id) => {
                    setSwitcherOpen(false)
                    if (id !== taskId) selectTask(id)
                  }}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <span aria-hidden="true" className="mx-2 h-5 w-px bg-border" />
      </div>
      <h2 className="min-w-0 flex-1 truncate text-base font-semibold" title={selectedTask?.name}>
        {selectedTask?.name ?? t('settings.scheduledTasks.title')}
      </h2>
      {selectedTask && (
        <ScheduledTaskActions
          key={selectedTask.id}
          task={selectedTask}
          agentName={agentName ?? undefined}
          onDeleted={() => handleTaskDeleted(selectedTask.id)}
        />
      )}
    </header>
  )
  const toolbar = (
    <div className="flex min-h-(--navbar-height) flex-wrap items-center gap-3 px-4 py-1.5">
      {agentName && (
        <span className="max-w-40 truncate text-xs text-muted-foreground" title={agentName}>
          {agentName}
        </span>
      )}
      {selectedTask?.trigger && (
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <Clock3 className="size-3.5 shrink-0" />
          <span className="truncate">{getTriggerSummary(selectedTask.trigger, t)}</span>
        </span>
      )}
      {(runId ? selectedRun : selectedTask?.runSummary) && (
        <Tooltip content={hint} placement="bottom" asChild>
          <span
            className={`text-xs ${status === 'failed' ? 'text-error-subtle-foreground' : ''} ${hint ? 'inline-flex cursor-help items-center gap-1' : ''}`}
            tabIndex={hint ? 0 : undefined}>
            {runId ? runLabel : selectedTask?.runSummary && <TaskRunSummaryLine summary={selectedTask.runSummary} />}
            {hint && <Info aria-hidden className="size-3.5 shrink-0 text-error-subtle-foreground" />}
          </span>
        </Tooltip>
      )}
      <span className="flex-1" aria-hidden="true" />
      {conversation.result && (!!conversation.result.logs.length || !!selectedRun) && (
        <Select value={runId ?? conversation.result.runId ?? ''} onValueChange={selectRun}>
          <SelectTrigger className="w-auto max-w-full" aria-label={t('scheduledTasks.conversation')}>
            <SelectValue placeholder={t('scheduledTasks.conversation')} />
          </SelectTrigger>
          <SelectContent className="max-h-[min(20rem,var(--radix-select-content-available-height))]">
            {runId && conversation.result.startedAt && !conversation.result.logs.some((log) => log.id === runId) && (
              <SelectItem value={runId}>{formatTaskCardTime(conversation.result.startedAt)}</SelectItem>
            )}
            {conversation.result.logs.map((log) => (
              <SelectItem key={log.id} value={log.id}>
                {formatTaskCardTime(log.startedAt)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {conversation.newerRunId && (
        <Button size="sm" variant="outline" onClick={() => selectRun(conversation.newerRunId!)}>
          {t('scheduledTasks.latest')}
        </Button>
      )}
      {conversation.hasMore && (
        <Button variant="ghost" size="sm" disabled={conversation.loading} onClick={() => void conversation.loadMore()}>
          {t('scheduledTasks.older')}
        </Button>
      )}
    </div>
  )
  const pending = taskLoading || conversation.loading || conversation.sessionLoading
  const error = taskError ?? conversation.error
  const waitingForFirstRun =
    (selectedTask?.status === 'active' || selectedTask?.status === 'paused') &&
    !selectedTask.runSummary &&
    !conversation.result?.total
  const empty = (
    <div
      className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground"
      role={error ? 'alert' : 'status'}>
      <p>
        {error
          ? t('scheduledTasks.unavailable')
          : pending
            ? t('common.loading')
            : !taskId
              ? t('scheduledTasks.select')
              : conversation.hasMore
                ? t('scheduledTasks.moreHistory')
                : waitingForFirstRun
                  ? t('agent.tasks.reuseSession.pending')
                  : t('scheduledTasks.noConversation')}
      </p>
      {hint && !pending && <p className="whitespace-pre-wrap break-words select-text">{hint}</p>}
      {!!error && (
        <Button
          variant="outline"
          onClick={() => {
            void refreshTask()
            conversation.retry()
          }}>
          {t('common.retry')}
        </Button>
      )}
      {conversation.hasMore && (
        <Button variant="outline" disabled={conversation.loading} onClick={() => void conversation.loadMore()}>
          {t('scheduledTasks.older')}
        </Button>
      )}
    </div>
  )
  const storedResult =
    selectedRun && !error && !pending ? (
      <div className="h-full min-h-0 overflow-y-auto p-6 text-sm select-text">
        <p className="mb-4 text-muted-foreground">{t('scheduledTasks.noConversation')}</p>
        <p>
          {t('agent.tasks.logs.runAt')}: {formatTaskCardTime(selectedRun.startedAt)}
        </p>
        <p>
          {t('agent.tasks.logs.status')}: {runLabel}
        </p>
        {selectedRun.result !== null && (
          <section className="mt-4">
            <h2>{t('agent.tasks.logs.result')}</h2>
            <p className="whitespace-pre-wrap break-words">{selectedRun.result}</p>
          </section>
        )}
        {storedError && (
          <section className="mt-4">
            <h2>{t('common.error')}</h2>
            <p className="whitespace-pre-wrap break-words">{storedError}</p>
          </section>
        )}
        {selectedRun.result === null && !storedError && <p className="mt-4">{t('scheduledTasks.noStoredResult')}</p>}
      </div>
    ) : (
      empty
    )
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {taskId && taskHeader}
      {taskId ? (
        <AgentChat
          conversationBootstrap={bootstrap}
          locateMessageId={locateMessageId}
          locateToEnd={locateToEnd}
          onLocateMessageHandled={clearLocate}
          showResourceListControls={false}
          conversationToolbar={toolbar}
          hideSkillsToolbar
          centerSurface={!conversation.session ? { content: storedResult } : null}
        />
      ) : (
        catalog
      )}
      {taskId && conversation.session && !!error && (
        <div role="alert" className="flex items-center gap-2 px-3 py-1 text-sm">
          {t('agent.tasks.logs.loadError')}
          <Button variant="ghost" onClick={conversation.retry}>
            {t('common.retry')}
          </Button>
        </div>
      )}
      {createOpen !== undefined && (
        <Suspense fallback={<p role="status">{t('common.loading')}</p>}>
          <SelectableTaskFormDialog
            agentNotice={
              !agentsLoading &&
              (agentsError || !availableAgents?.items.length) && (
                <div role="status" className="flex items-center gap-2 p-3">
                  {agentsError ? t('agent.tasks.error.loadFailed') : t('settings.scheduledTasks.noAgents')}
                  {agentsError ? (
                    <Button onClick={() => void refreshAgents()}>{t('common.retry')}</Button>
                  ) : (
                    <Button
                      onClick={() => {
                        changeCreateOpen(false)
                        void navigate({ to: '/app/agents' })
                      }}>
                      {t('title.work')}
                    </Button>
                  )}
                </div>
              )
            }
            open={createOpen}
            agents={availableAgents?.items ?? []}
            onOpenChange={changeCreateOpen}
            onCreate={async (agentId, form) => {
              const created = await createTask(agentId, form)
              // MEA:scheduled-task-notification-route Keep the current list and filter after creation.
              // if (!created) return false
              // selectTask(created.id)
              // return true
              return !!created
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
