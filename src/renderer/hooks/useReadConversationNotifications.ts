import { useEffect } from 'react'

import { dataApiService } from '@data/DataApiService'
import { loggerService } from '@logger'
import type { ReadConversationNotifications } from '@shared/data/api/schemas/notifications'

const logger = loggerService.withContext('useReadConversationNotifications')

export function isNotificationWindowFocused() {
  return document.hasFocus() && document.visibilityState === 'visible'
}

export function useReadConversationNotifications(target: ReadConversationNotifications | undefined) {
  const conversationType = target && 'conversationType' in target ? target.conversationType : undefined
  const conversationId = target && 'conversationId' in target ? target.conversationId : undefined
  const taskId = target && 'taskId' in target ? target.taskId : undefined
  const runId = target && 'runId' in target ? target.runId : undefined
  useEffect(() => {
    const body =
      taskId && runId
        ? { taskId, runId }
        : conversationType && conversationId
          ? { conversationType, conversationId }
          : undefined
    if (!body) return
    const markRead = () => {
      if (!isNotificationWindowFocused()) return
      void dataApiService
        .post('/notifications/read-conversation', { body })
        .catch((error) => logger.error('Failed to mark conversation notifications read', error as Error))
    }
    markRead()
    window.addEventListener('focus', markRead)
    document.addEventListener('visibilitychange', markRead)
    return () => {
      window.removeEventListener('focus', markRead)
      document.removeEventListener('visibilitychange', markRead)
    }
  }, [conversationType, conversationId, taskId, runId])
}
