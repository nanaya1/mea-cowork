import type { CherryUIMessage } from '@shared/data/types/message'

import { useStreamCommands } from './useStreamCommands'
import { useTopicDbRefreshOnAwaitingApproval, useTopicStreamStatus } from './useTopicStreamStatus'

export function useChatWithHistory(
  topicId: string,
  initialMessagesOrRefresh: CherryUIMessage[] | (() => Promise<CherryUIMessage[] | void>),
  maybeRefresh?: () => Promise<CherryUIMessage[] | void>
) {
  const initialMessages = typeof initialMessagesOrRefresh === 'function' ? [] : initialMessagesOrRefresh
  const refresh = typeof initialMessagesOrRefresh === 'function' ? initialMessagesOrRefresh : maybeRefresh ?? (async () => [])
  const commands = useStreamCommands(topicId, initialMessages)
  const { activeExecutions } = useTopicStreamStatus(topicId)
  useTopicDbRefreshOnAwaitingApproval(topicId, async () => {
    await refresh()
  })
  return { ...commands, activeExecutions }
}
