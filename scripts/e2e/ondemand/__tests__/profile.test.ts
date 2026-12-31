import type { Page } from '@playwright/test'
import { expect, it, vi } from 'vitest'

import { prepareAuthenticatedProfile } from '../profile'

const config = { baseUrl: 'http://127.0.0.1:1234', apiKey: 'test', model: 'test-chat' }
const embedding = { ...config, model: 'test-embedding' }

function profilePage(id: string) {
  const evaluate = vi.fn()
  const page = {
    locator: () => ({ first: () => ({ evaluate: (read: (element: { id: string }) => string) => read({ id }) }) }),
    evaluate
  } as unknown as Page
  return { page, evaluate }
}

it.each([
  ['personal-login-title', 'Sign-in required'],
  ['personal-migration-title', 'Profile migration pending']
])('stops before writing profile data on %s', async (id, message) => {
  const { page, evaluate } = profilePage(id)
  await expect(prepareAuthenticatedProfile(page, config, embedding)).rejects.toThrow(message)
  expect(evaluate).not.toHaveBeenCalled()
})

it('prepares both test providers in a ready workspace without changing onboarding state', async () => {
  const { page, evaluate } = profilePage('')
  const request = vi.fn(async ({ method }: { method: string }) => ({ status: method === 'POST' ? 201 : 200 }))
  const setMultiple = vi.fn()
  vi.stubGlobal('window', { api: { dataApi: { request }, preference: { setMultiple } } })
  try {
    evaluate.mockImplementation((run, input) => run(input))
    await prepareAuthenticatedProfile(page, config, embedding)
    expect(request).toHaveBeenCalledTimes(6)
    for (const name of ['雪浪工匠测试服务商', '雪浪工匠测试嵌入服务商']) {
      expect(request).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'POST', path: '/providers', body: expect.objectContaining({ name }) })
      )
    }
    expect(setMultiple).toHaveBeenCalledWith({
      'chat.default_model_id': expect.any(String),
      'feature.translate.model_id': expect.any(String),
      'app.privacy.data_collection.enabled': false
    })
  } finally {
    vi.unstubAllGlobals()
  }
})
