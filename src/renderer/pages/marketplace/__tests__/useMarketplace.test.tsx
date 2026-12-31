import { MockUseCacheUtils } from '@test-mocks/renderer/useCache'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ipcApi } from '@renderer/ipc'
import type { MarketplaceSkill } from '@shared/types/skillMarketplace'

import { useMarketplace } from '../useMarketplace'

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: vi.fn() } }))

const cacheKey = 'feature.marketplace.skill_catalog'
const skill: MarketplaceSkill = {
  id: 'writing',
  name: { en: 'Writing', zh: null },
  description: { en: 'Write documents', zh: null },
  domain: 'Other',
  author: '',
  version: '',
  tags: [],
  githubRepoUrl: null,
  sourceUrl: null,
  icon: null,
  packageName: null,
  packageSize: null,
  hasPackage: true,
  downloadUrl: null,
  downloads: 0,
  releaseDate: '',
  members: [],
  membersKnown: false,
  isCollection: false
}

function wrapper({ children }: { children: ReactNode }) {
  return <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
}

beforeEach(() => {
  MockUseCacheUtils.resetMocks()
  vi.mocked(ipcApi.request).mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)

it('ignores the retired catalog and its cache without requesting a fallback source', () => {
  MockUseCacheUtils.setPersistCacheValue(cacheKey, [skill])
  const { result } = renderHook(() => useMarketplace(), { wrapper })
  expect(result.current.catalog.data).toBeUndefined()
  expect(vi.mocked(ipcApi.request).mock.calls.some(([route]) => route.startsWith('skill.marketplace.'))).toBe(false)
})
it('keeps a subscription catalog separate from the persisted curated catalog', async () => {
  MockUseCacheUtils.setPersistCacheValue(cacheKey, [skill])
  const subscribed = { ...skill, id: 'subscribed' }
  vi.mocked(ipcApi.request).mockImplementation(async (route) => {
    if (route === 'skill.subscription.list' || route === 'skill.subscription.refresh') {
      return { items: [subscribed], skipped: 0 } as never
    }
    return undefined as never
  })
  const { result } = renderHook(() => useMarketplace('feed'), { wrapper })
  expect(result.current.catalog.data).not.toEqual([skill])
  await waitFor(() => expect(result.current.catalog.data).toEqual([subscribed]))
  expect(MockUseCacheUtils.getPersistCacheValue(cacheKey)).toEqual([skill])
})
