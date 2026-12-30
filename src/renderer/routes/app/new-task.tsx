import { createFileRoute } from '@tanstack/react-router'
import * as z from 'zod'

import NewTaskPage from '@renderer/pages/workspace/NewTaskPage'

export const Route = createFileRoute('/app/new-task')({
  validateSearch: (search) =>
    z
      .object({
        mode: z.enum(['chat', 'agent']).optional(),
        agentId: z.string().min(1).optional(),
        guideQuestion: z.string().optional(),
        mcpServerId: z.string().min(1).optional(),
        skillId: z.string().min(1).optional()
      })
      .parse(search),
  component: NewTaskPage
})
