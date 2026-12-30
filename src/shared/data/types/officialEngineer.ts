import * as z from 'zod'

export const EngineerFacetSchema = z.strictObject({
  code: z.string().min(1),
  name: z.string()
})

export const EngineerResourceStatusSchema = z.enum(['active', 'disabled', 'pending', 'offline', 'error'])

export const EngineerSkillSchema = z.strictObject({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  name: z.string(),
  displayName: z.string().nullish(),
  description: z.string().nullish(),
  iconFileCode: z.string().nullish(),
  status: EngineerResourceStatusSchema,
  enabled: z.union([z.literal(0), z.literal(1)]),
  version: z.string().min(1).max(30),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/i),
  packageFileCode: z.string().regex(/^[a-f0-9]{32}$/i),
  author: z.string().nullish(),
  updateTime: z.string().nullish(),
  downloadCount: z.number().int().nonnegative().nullish(),
  categories: z.array(EngineerFacetSchema).nullish(),
  tagItems: z.array(EngineerFacetSchema).nullish(),
  sizeBytes: z.number().int().nonnegative().nullish(),
  statusReason: z.string().nullish(),
  offlineReason: z.string().nullish()
})

export const EngineerToolSchema = z.strictObject({
  name: z.string().min(1)
})

export const EngineerConnectorSchema = z.strictObject({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  name: z.string(),
  displayName: z.string().nullish(),
  description: z.string().nullish(),
  iconFileCode: z.string().nullish(),
  status: EngineerResourceStatusSchema,
  enabled: z.union([z.literal(0), z.literal(1)]),
  version: z.string().min(1).max(30),
  transportType: z.string().min(1),
  baseUrl: z.string().nullish(),
  configJson: z.string().nullish(),
  tools: z.array(EngineerToolSchema).default([]),
  statusReason: z.string().nullish(),
  offlineReason: z.string().nullish()
})

export const EngineerCardSchema = z.strictObject({
  id: z.number().int().positive(),
  version: z.string().min(1).max(30),
  contentHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .nullish(),
  name: z.string(),
  description: z.string(),
  avatarKey: z.string().nullish(),
  iconFileCode: z
    .string()
    .regex(/^[a-f0-9]{32}$/i)
    .nullish(),
  recruitCount: z.number().int().nonnegative(),
  publishedAt: z.string().nullish(),
  categories: z.array(EngineerFacetSchema).nullish(),
  tags: z.array(EngineerFacetSchema).nullish()
})

export const EngineerDetailSchema = EngineerCardSchema.extend({
  guideQuestions: z.array(z.string()).default([]),
  changeNote: z.string().nullish(),
  skills: z.array(EngineerSkillSchema).default([]),
  connectors: z.array(EngineerConnectorSchema).default([])
})

export const EngineerSnapshotSchema = EngineerDetailSchema.extend({
  instructions: z.string(),
  schemaVersion: z.number().int().positive().nullish()
})

export const EngineerListResponseSchema = z.strictObject({
  items: z.array(EngineerCardSchema),
  total: z.number().int().nonnegative()
})

export const EngineerRecruitResultSchema = z.strictObject({
  snapshot: EngineerSnapshotSchema,
  contentHash: z.string().regex(/^[a-f0-9]{64}$/i),
  recruitCount: z.number().int().nonnegative().nullish(),
  counted: z.boolean().nullish()
})

export const EngineerBlockedItemSchema = z.strictObject({
  kind: z.enum(['engineer', 'skill', 'mcp']),
  id: z.union([z.number().int().positive(), z.string().min(1)]),
  /** Local resource ID when the blocked item is backed by an installed resource. */
  localResourceId: z.string().min(1).nullish(),
  version: z.string().nullish(),
  reason: z.string(),
  message: z.string().nullish()
})

export const EngineerVersionCheckResultSchema = z.strictObject({
  id: z.number().int().positive(),
  version: z.string(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/i),
  marketStatus: z.enum(['published', 'unavailable']),
  latestVersion: z.string().nullish(),
  updateAvailable: z.boolean(),
  canRun: z.boolean(),
  blockedBy: z.array(EngineerBlockedItemSchema).default([]),
  recruitCount: z.number().int().nonnegative().nullish()
})

export const EngineerVersionCheckResponseSchema = z.strictObject({
  items: z.array(EngineerVersionCheckResultSchema)
})

export type EngineerFacet = z.infer<typeof EngineerFacetSchema>
export type EngineerSkill = z.infer<typeof EngineerSkillSchema>
export type EngineerTool = z.infer<typeof EngineerToolSchema>
export type EngineerConnector = z.infer<typeof EngineerConnectorSchema>
export type EngineerCard = z.infer<typeof EngineerCardSchema>
export type EngineerDetail = z.infer<typeof EngineerDetailSchema>
export type EngineerSnapshot = z.infer<typeof EngineerSnapshotSchema>
export type EngineerListResponse = z.infer<typeof EngineerListResponseSchema>
export type EngineerRecruitResult = z.infer<typeof EngineerRecruitResultSchema>
export type EngineerBlockedItem = z.infer<typeof EngineerBlockedItemSchema>
export type EngineerVersionCheckResult = z.infer<typeof EngineerVersionCheckResultSchema>
export type EngineerVersionCheckResponse = z.infer<typeof EngineerVersionCheckResponseSchema>

export const EngineerPreflightResultSchema = z.strictObject({
  agentId: z.string().min(1),
  officialId: z.number().int().positive().nullable(),
  snapshotId: z.string().nullable(),
  canRun: z.boolean(),
  blockedBy: z.array(EngineerBlockedItemSchema).default([]),
  checkedAt: z.number().int().positive()
})

export type EngineerPreflightResult = z.infer<typeof EngineerPreflightResultSchema>

export type EngineerListQuery = {
  keyword?: string
  sort?: 'default' | 'latest' | 'hot'
  page?: number
  pageSize?: number
}

export type EngineerRecruitCommand = {
  id: number
  version: string
  contentHash?: string
}

export type EngineerVersionIdentity = {
  id: number
  version: string
  contentHash: string
}

export type EngineerUpdateCommand = EngineerVersionIdentity & {
  targetVersion: string
  targetContentHash: string
  purpose?: 'update' | 'repair'
}

export type EngineerLocalProfile = {
  agentId: string
  officialId: number
  source?: 'official'
  currentVersion: string
  currentContentHash: string
  currentSnapshotId: string
  isEnabled: boolean
  lastCheckedAt?: number
  latestVersion?: string
  updateAvailable?: boolean
  marketStatus?: 'published' | 'unavailable'
  removed?: boolean
}
