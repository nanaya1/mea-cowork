import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/app/toolbox')({
  beforeLoad: () => {
    throw redirect({ to: '/app/new-task' })
  }
})
