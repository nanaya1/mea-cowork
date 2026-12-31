import * as z from 'zod'

import { defineRoute } from '../define'

/** The gateway account profile, or null when the profile endpoint has nothing. */
const xuelangProfileSchema = z.object({
  displayName: z.string().nullable(),
  username: z.string().nullable(),
  email: z.string().nullable(),
  group: z.string().nullable()
})

/** Balance plus optional profile, returned to the settings panel. */
const xuelangBalanceSchema = z.object({
  balance: z.number(),
  profile: xuelangProfileSchema.nullable()
})

export type XuelangProfile = z.infer<typeof xuelangProfileSchema>
export type XuelangBalance = z.infer<typeof xuelangBalanceSchema>

const apiHostInput = z.object({
  apiHost: z.string(),
  providerId: z.literal('xuelang')
})

export const xuelangRequestSchemas = {
  'xuelang.get_balance': defineRoute({ input: apiHostInput, output: xuelangBalanceSchema }),
  'xuelang.logout': defineRoute({ input: apiHostInput, output: z.void() })
}
