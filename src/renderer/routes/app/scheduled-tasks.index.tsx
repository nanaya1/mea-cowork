import { createFileRoute } from '@tanstack/react-router'

import ScheduledTasksPage from '@renderer/pages/agents/ScheduledTasksPage'

// MEA:scheduled-task-notification-route Keep the sidebar on the existing task layout.
// Task result notification routes land here; ScheduledTasksPage locates the run by runId.
export const Route = createFileRoute('/app/scheduled-tasks/')({ component: ScheduledTasksPage })
