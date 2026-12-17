import * as z from 'zod'

export const updateState = z.object({
  revision: z.number(),
  phase: z.enum(['idle', 'checking', 'available', 'downloading', 'ready', 'installing', 'error', 'current']),
  required: z.boolean(),
  message: z.string(),
  version: z.string(),
  notes: z.string(),
  size: z.number(),
  received: z.number(),
  target: z.string(),
  installer: z.string().optional(),
  reminderDismissed: z.boolean(),
  automatic: z.boolean(),
  autoDownload: z.boolean()
})
export type UpdateState = z.infer<typeof updateState>
export const updateCommand = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['startup', 'poll', 'check', 'status', 'cancel', 'stop_waiting']) }),
  z.object({
    action: z.enum(['dismiss', 'dismiss_ready', 'download', 'reveal', 'install']),
    target: z.string().min(1)
  }),
  z.object({ action: z.literal('autoDownload'), enabled: z.boolean() })
])
export type UpdateCommand = z.infer<typeof updateCommand>
