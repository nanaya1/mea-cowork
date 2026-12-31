import { createFileRoute } from '@tanstack/react-router'

import ScheduledTasksPage from '@renderer/pages/agents/ScheduledTasksPage'

// MEA:scheduled-task-notification-route The catalog and AgentChat detail share this route.
// Task result notification routes land here; ScheduledTasksPage locates the run by runId.
export const Route = createFileRoute('/app/scheduled-tasks/')({ component: ScheduledTasksPage })
