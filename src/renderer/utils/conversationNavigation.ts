import { cacheService } from '@renderer/data/CacheService'
import { getSidebarApp, type SidebarApp, tabBelongsToApp } from '@renderer/utils/sidebar'
import type { Tab } from '@shared/data/cache/cacheValueTypes'
import type { ConversationNavigationTarget, ConversationOwnershipTarget } from '@shared/types/navigation'

export function getConversationSidebarApp(target: ConversationNavigationTarget): SidebarApp | undefined {
  return getSidebarApp(target.conversationType === 'agent' ? 'agents' : 'assistants')
}

export function findConversationTab(tabs: readonly Tab[], target: ConversationOwnershipTarget): Tab | undefined {
  if ('taskId' in target) {
    return tabs.find((tab) => {
      const binding = taskBinding(tab)
      return !!target.runId && binding?.taskId === target.taskId && binding.selectedRunId === target.runId
    })
  }
  const app = getConversationSidebarApp(target)
  if (!app?.conversationRoute) return undefined

  return tabs.find((tab) => {
    if (tab.type !== 'route') return false
    if (target.conversationType === 'agent' && taskBinding(tab)?.sessionId === target.conversationId) return true
    return tabBelongsToApp(app, tab.url) && app.conversationRoute?.keyFromUrl(tab.url) === target.conversationId
  })
}

function taskBinding(tab: Tab) {
  if (tab.type !== 'route') return
  const url = new URL(tab.url, 'app://x')
  if (url.pathname !== '/app/scheduled-tasks') return
  const binding = cacheService.getCasual<{
    taskId: string
    runId?: string
    selectedRunId?: string
    sessionId?: string
  }>(`scheduled-task.conversation.${tab.id}`)
  if (binding?.taskId === url.searchParams.get('taskId') && (binding.runId ?? null) === url.searchParams.get('runId'))
    return binding
  return undefined
}
