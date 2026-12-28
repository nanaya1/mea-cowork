import {
  AlarmClockCheck,
  Check,
  Clock3,
  CirclePlay,
  MoreHorizontal,
  Pause,
  PencilLine,
  Play,
  Trash2
} from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip
} from '@cherrystudio/ui'
import { ResourceList } from '@renderer/components/chat/resourceList/base'
import { catalogCardClass } from '@renderer/components/resourceCatalog/CatalogCard'
import { getTriggerSummary } from '@renderer/components/ScheduledTask/scheduleForm'
import {
  type useAllTasks,
  useDeleteTask,
  useRunTask,
  useSetTaskEnabled,
  useUpdateTask
} from '@renderer/hooks/agent/useTasks'
import { cn } from '@renderer/utils/style'
import type { ScheduledTaskListItem } from '@shared/data/api/schemas/agents'

const SelectableTaskFormDialog = lazy(() =>
  import('@renderer/components/ScheduledTask/SelectableTaskFormDialog').then((module) => ({
    default: module.SelectableTaskFormDialog
  }))
)

export interface ScheduledTaskGroupProps {
  status: Exclude<ScheduledTaskListItem['status'], 'missed'>
  source: ReturnType<typeof useAllTasks>
  currentTaskId?: string
  agents: ReadonlyMap<string, string>
  onSelect: (taskId: string) => void
  onDeleted?: (taskId: string) => void | Promise<void>
}

const statusColors = { active: 'bg-success', paused: 'bg-warning', completed: 'bg-info' }

type TaskActionProps = {
  task: ScheduledTaskListItem
  agentName?: string
  onDeleted?: () => void | Promise<void>
}

export function ScheduledTaskActions({ task, agentName, onDeleted }: TaskActionProps) {
  const { t } = useTranslation()
  const { setTaskEnabled } = useSetTaskEnabled()
  const { runTask } = useRunTask()
  const { updateTask } = useUpdateTask()
  const { deleteTask } = useDeleteTask()
  const [busy, setBusy] = useState(false)
  // Keep dialogs mounted after first use so they can finish their exit animations.
  const [editOpen, setEditOpen] = useState<boolean>()
  const [deleteOpen, setDeleteOpen] = useState<boolean>()
  const paused = task.status === 'paused'
  const perform = async (command: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await command()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <DropdownMenu>
        <Tooltip title={t('common.more')}>
          <DropdownMenuTrigger asChild>
            <ResourceList.HeaderActionButton disabled={busy} aria-label={`${t('common.more')} ${task.name}`}>
              <MoreHorizontal className="size-4" />
            </ResourceList.HeaderActionButton>
          </DropdownMenuTrigger>
        </Tooltip>
        <DropdownMenuContent align="end">
          {task.status !== 'completed' && (
            <>
              <DropdownMenuGroup>
                {(task.status === 'active' || paused) && (
                  <DropdownMenuItem
                    disabled={busy}
                    onSelect={() => void perform(() => setTaskEnabled(task.agentId, task.id, paused))}>
                    {paused ? <CirclePlay /> : <Pause />}
                    {t(paused ? 'scheduledTasks.resume' : 'agent.tasks.pause')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem disabled={busy} onSelect={() => void perform(() => runTask(task.agentId, task.id))}>
                  <Play />
                  {t('scheduledTasks.runNow')}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={busy} onSelect={() => setEditOpen(true)}>
                  <PencilLine />
                  {t('common.edit')}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" disabled={busy} onSelect={() => setDeleteOpen(true)}>
              <Trash2 />
              {t('agent.tasks.delete.label')}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {editOpen !== undefined && (
        <Suspense fallback={null}>
          <SelectableTaskFormDialog
            open={editOpen}
            task={task}
            agents={[{ id: task.agentId, name: agentName ?? task.agentId }]}
            onOpenChange={setEditOpen}
            onUpdate={async (patch) => !!(await updateTask(task.agentId, task.id, patch))}
          />
        </Suspense>
      )}
      {deleteOpen !== undefined && (
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={t('agent.tasks.delete.confirm')}
          description={t('agent.tasks.delete.description')}
          confirmText={t('agent.tasks.delete.label')}
          cancelText={t('agent.tasks.cancel')}
          destructive
          confirmLoading={busy}
          cancelDisabled={busy}
          onConfirm={async () => {
            if (busy) return false
            setBusy(true)
            try {
              return await deleteTask(task.agentId, task.id, { onDeleted })
            } finally {
              setBusy(false)
            }
          }}
        />
      )}
    </>
  )
}

function TaskCard({
  task,
  statusLabel,
  agentName,
  onSelect,
  onDeleted
}: TaskActionProps & { statusLabel: string; onSelect: () => void }) {
  const { t } = useTranslation()
  const status = task.status === 'missed' ? 'paused' : task.status
  const trigger = getTriggerSummary(task.trigger, t)
  return (
    <div className={cn(catalogCardClass, 'p-0')}>
      <button
        type="button"
        className="block w-full min-w-0 cursor-pointer rounded-2xl p-4 text-left focus-visible:outline-ring"
        onClick={onSelect}>
        <span className="flex min-w-0 items-center gap-2.5 pr-7">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
            <AlarmClockCheck className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1">
              <span className="truncate text-[15px] font-semibold leading-5" title={task.name}>
                {task.name}
              </span>
              <Tooltip content={statusLabel} asChild>
                <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">
                  <span className={`size-2 rounded-full ${statusColors[status]}`} />
                </span>
              </Tooltip>
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="truncate" title={agentName ?? task.agentId}>
                {agentName ?? task.agentId}
              </span>
              <span aria-hidden="true">·</span>
              <Clock3 className="size-3 shrink-0" />
              <span className="min-w-0 truncate" title={trigger}>
                {trigger}
              </span>
            </span>
          </span>
        </span>
        <span className="mt-3 block min-h-11 text-[13px] leading-[22px] text-muted-foreground">
          {task.status === 'missed' && (
            <span className="block text-xs leading-[22px] text-warning-subtle-foreground">
              {t('scheduledTasks.missedTime')}
            </span>
          )}
          <span className={task.status === 'missed' ? 'block truncate' : 'line-clamp-2 break-words'}>
            {task.prompt}
          </span>
        </span>
        <span className="sr-only">{statusLabel}</span>
      </button>
      <div className="absolute right-3 top-3">
        <ScheduledTaskActions task={task} agentName={agentName} onDeleted={onDeleted} />
      </div>
    </div>
  )
}

export function ScheduledTaskGroup({
  status,
  source,
  agents,
  onSelect,
  onDeleted,
  currentTaskId
}: ScheduledTaskGroupProps) {
  const { t } = useTranslation()
  // MEA:scheduled-task-notification-route Status tabs replace independent collapsible sections.
  // const [expanded, setExpanded] = useState(true)
  // const contentId = useId()
  const statusLabel = {
    active: t('agent.tasks.status.active'),
    paused: t('agent.tasks.status.paused'),
    completed: t('agent.tasks.status.completed')
  }[status]
  return (
    <section aria-label={statusLabel} className={currentTaskId ? 'flex flex-col gap-0.5' : 'contents'}>
      {currentTaskId && (
        <h3 className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
          {statusLabel} · {source.total}
        </h3>
      )}
      {source.error ? (
        <div role="alert" className="col-span-full p-2 text-sm">
          <p>{t('agent.tasks.error.loadFailed')}</p>
          <Button variant="ghost" onClick={() => void source.refetch()}>
            {t('common.retry')}
          </Button>
        </div>
      ) : source.isLoading ? (
        <p role="status" className="col-span-full p-2 text-sm text-muted-foreground">
          {t('common.loading')}
        </p>
      ) : source.tasks.length === 0 ? (
        <p className="col-span-full py-10 text-center text-sm text-muted-foreground">
          {t('scheduledTasks.emptyGroup')}
        </p>
      ) : (
        source.tasks.map((task) =>
          currentTaskId ? (
            <Button
              key={task.id}
              variant="ghost"
              aria-current={currentTaskId === task.id ? 'page' : undefined}
              className="h-auto w-full justify-start gap-2.5 rounded-lg px-2 py-2 text-left aria-[current=page]:bg-resource-list-row-selected"
              onClick={() => onSelect(task.id)}>
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${statusColors[status]}`} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate font-medium" title={task.name}>
                  {task.name}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {agents.get(task.agentId) ?? task.agentId} · {getTriggerSummary(task.trigger, t)}
                </span>
                {task.status === 'missed' && (
                  <span className="text-xs text-warning-subtle-foreground">{t('scheduledTasks.missedTime')}</span>
                )}
              </span>
              {currentTaskId === task.id && <Check className="size-4 shrink-0" />}
            </Button>
          ) : (
            <TaskCard
              key={task.id}
              task={task}
              statusLabel={statusLabel}
              agentName={agents.get(task.agentId)}
              onSelect={() => onSelect(task.id)}
              onDeleted={() => onDeleted?.(task.id)}
            />
          )
        )
      )}
      {(source.hasPrev || source.hasNext) && (
        <nav aria-label={statusLabel} className="col-span-full flex items-center justify-center gap-3">
          {!currentTaskId && (
            <span className="text-xs text-muted-foreground">
              {statusLabel} · {source.total}
            </span>
          )}
          <Button variant="ghost" size="sm" disabled={!source.hasPrev || source.isLoading} onClick={source.prevPage}>
            {t('common.previous')}
          </Button>
          <span className="text-xs text-muted-foreground">
            {source.page} / {source.pageCount}
          </span>
          <Button variant="ghost" size="sm" disabled={!source.hasNext || source.isLoading} onClick={source.nextPage}>
            {t('common.next')}
          </Button>
        </nav>
      )}
    </section>
  )
}
