import { useMemo } from 'react'

import type { NotificationTarget } from '@shared/data/types/notification'
import { announcementPlainText } from '@shared/utils/announcementMarkdown'

/** Collapsed plain-text preview. The expanded Markdown body renders outside the item button. */
export default function NotificationAnnouncement({
  id,
  announcement,
  expanded = false
}: {
  id: string
  announcement: Extract<NotificationTarget, { kind: 'announcement' }>,
  expanded?: boolean
}) {
  const preview = useMemo(() => announcementPlainText(announcement.content), [announcement.content])
  return (
    <span
      id={`notification-${id}`}
      className={
        expanded
          ? 'block whitespace-pre-wrap wrap-anywhere text-sm'
          : 'block max-h-[2lh] overflow-hidden whitespace-pre-wrap wrap-anywhere text-sm [mask-image:linear-gradient(to_bottom,black_75%,transparent)]'
      }>
      {expanded ? announcement.content : preview}
    </span>
  )
}
