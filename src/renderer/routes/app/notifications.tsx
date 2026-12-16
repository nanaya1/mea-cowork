import { createFileRoute } from '@tanstack/react-router'

import { NotificationCenterPage } from '@renderer/components/NotificationCenter'

export const Route = createFileRoute('/app/notifications')({
  validateSearch: (search) => ({ id: typeof search.id === 'string' ? search.id : undefined }),
  component: Notifications
})

function Notifications() {
  const { id } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <NotificationCenterPage
      key={id}
      requestedId={id}
      onDismissRequested={() => void navigate({ search: { id: undefined }, replace: true })}
    />
  )
}
