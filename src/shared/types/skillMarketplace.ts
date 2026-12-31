import * as z from 'zod'

import type { InstalledSkill } from './skill'

const localizedTextSchema = z.object({ en: z.string(), zh: z.string().nullable() })

const marketplaceSkillSchema = z.object({
  id: z.string().min(1),
  name: localizedTextSchema,
  description: localizedTextSchema,
  domain: z.string(),
  author: z.string(),
  version: z.string(),
  tags: z.array(z.string()),
  githubRepoUrl: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  icon: z.string().nullable(),
  packageName: z.string().nullable(),
  packageSize: z.number().int().nonnegative().nullable(),
  hasPackage: z.boolean(),
  downloadUrl: z.url().nullable(),
  downloads: z.number().int().nonnegative(),
  releaseDate: z.string()
})

type SkillSummary = z.infer<typeof marketplaceSkillSchema>
export type MarketplaceSkillMember = { path: string; name: string }
export type MarketplaceSkill = Omit<SkillSummary, 'downloads'> & {
  downloads: number | null
  subscription?: { sourceId: string; kind: 'github' | 'zip'; url: string }
  members: MarketplaceSkillMember[]
  membersKnown: boolean
  isCollection: boolean
}
export type MarketplaceSkillDetail = MarketplaceSkill & { longDescription: z.infer<typeof localizedTextSchema> }
export type MarketplaceSkillPage = {
  items: MarketplaceSkill[]
  pagination: { total: number; limit: number; offset: number; hasMore: boolean }
}
export type MarketplaceInstallResult = {
  members: MarketplaceSkillMember[]
  installed: InstalledSkill[]
  alreadyInstalled: InstalledSkill[]
  failed: Array<{ path: string; name: string; error: string }>
}

export type SkillSubscriptionSource = {
  id: string
  url: string
  name: string
  kind: 'github' | 'rss' | 'json'
  createdAt: number
}

export type SkillSubscriptionSnapshot = {
  source: SkillSubscriptionSource
  items: MarketplaceSkillDetail[]
  fetchedAt: number
  skipped: number
}
