import { useTranslation } from 'react-i18next'

import { useQuery } from '@data/hooks/useDataApi'
import type { NotificationRecord } from '@shared/data/types/notification'

import { getTriggerSummary } from './ScheduledTask/scheduleForm'

export function useNotificationTaskIdentity({ target, title }: NotificationRecord) {
  const { t } = useTranslation()
  const conversation = target?.kind === 'conversation' ? target : null
  const scheduled = target?.kind === 'scheduled-task' ? target : null
  const swrOptions = { shouldRetryOnError: false }
  const session = useQuery('/agent-sessions/:sessionId', {
    params: { sessionId: conversation?.conversationId ?? '' },
    enabled: conversation?.conversationType === 'agent',
    swrOptions
  })
  const topic = useQuery('/topics/:id', {
    params: { id: conversation?.conversationId ?? '' },
    enabled: conversation?.conversationType === 'assistant',
    swrOptions
  })
  const task = useQuery('/agent-tasks/:taskId', {
    params: { taskId: scheduled?.taskId ?? '' },
    enabled: !!scheduled,
    swrOptions
  })
  const source = scheduled ? task : conversation?.conversationType === 'agent' ? session : topic
  const name = !source.error && source.data?.name?.trim()
  return {
    name: name || target?.result?.name?.trim() || title,
    schedule: scheduled && !task.error && task.data?.trigger ? getTriggerSummary(task.data.trigger, t) : null
  }
}
