import { useTranslation } from 'react-i18next'

import { dataApiService } from '@data/DataApiService'
import { loggerService } from '@logger'
import { useTabs } from '@renderer/hooks/tab'
import {
  isNotificationWindowFocused,
  useReadConversationNotifications
} from '@renderer/hooks/useReadConversationNotifications'
import { ipcApi, useIpcOn } from '@renderer/ipc'
import { playCompletionSound } from '@renderer/services/notification'
import { toast } from '@renderer/services/toast'
import { findConversationTab } from '@renderer/utils/conversationNavigation'
import { getSidebarApp, resolveSidebarActiveItem } from '@renderer/utils/sidebar'
import type { NotificationRecord } from '@shared/data/types/notification'

import { notificationCategoryIcons, notificationPreview } from './notificationPresentation'
import { NotificationTitle } from './NotificationTitle'

const logger = loggerService.withContext('ConversationNotificationRuntime')

/** Foreground-only presentation of main-prepared conversation notifications. */
export function ConversationNotificationRuntime(): null {
  const { activeTab } = useTabs()
  const { t } = useTranslation()

  const url = activeTab?.type === 'route' ? activeTab.url : undefined
  const appId = url && resolveSidebarActiveItem(url)
  const conversationId =
    url && (appId === 'agents' || appId === 'assistants')
      ? getSidebarApp(appId)?.conversationRoute?.keyFromUrl(url)
      : undefined
  useReadConversationNotifications(
    conversationId ? { conversationType: appId === 'agents' ? 'agent' : 'assistant', conversationId } : undefined
  )

  const matchesActiveTab = (target: NotificationRecord['target']) =>
    activeTab &&
    (target?.kind === 'conversation' || target?.kind === 'scheduled-task') &&
    findConversationTab([activeTab], target)

  useIpcOn('notification.completion_sound', ({ target }) => {
    if (isNotificationWindowFocused() && matchesActiveTab(target)) return
    playCompletionSound()
  })

  useIpcOn('notification.present', (notification) => {
    if (notification.category === 'system' && matchesActiveTab(notification.target)) {
      // The user may have entered this tab after the main process checked ownership.
      if (isNotificationWindowFocused() && notification.readAt == null) {
        void dataApiService
          .patch(`/notifications/${notification.id}`, { body: { read: true } })
          .catch((error) => logger.error('Failed to read incoming notification', error as Error))
      }
      return
    }

    const showToast =
      notification.target?.result?.status === 'failed' || notification.target?.result?.status === 'interrupted'
        ? toast.error
        : notification.category === 'usage' ||
            notification.kind === 'backup-failed' ||
            notification.kind === 'backup-warning'
          ? toast.warning
          : notification.category === 'official'
            ? toast.info
            : toast.success
    const Icon = notificationCategoryIcons[notification.category]
    showToast({
      key: notification.id,
      title: <NotificationTitle record={notification} />,
      description: notificationPreview(notification.message),
      icon: <Icon aria-hidden="true" className="size-4" />,
      timeout: 6000,
      onClick: () => {
        toast.closeToast(notification.id)
        void ipcApi.request('notification.activate', { id: notification.id }).catch((error) => {
          logger.error('Failed to activate notification', error as Error)
          toast.error(t('notification.center.activation_failed'))
        })
      }
    })
  })

  useIpcOn('notification.conversation', (notification) => {
    if (activeTab && findConversationTab([activeTab], notification.meta)) return

    toast.warning({
      key: notification.id,
      title: notificationPreview(notification.title, true),
      description: notificationPreview(notification.message),
      timeout: 6000,
      onClick: () => {
        toast.closeToast(notification.id)
        void ipcApi
          .request('navigation.focus_or_open_conversation', {
            target: notification.meta,
            title: notification.conversationName
          })
          .catch((error) => logger.error('Failed to open conversation from notification', error as Error))
      }
    })
  })

  return null
}
