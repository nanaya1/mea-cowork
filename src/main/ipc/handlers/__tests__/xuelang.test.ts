import { beforeEach, describe, expect, it, vi } from 'vitest'

const gatewayOAuthService = vi.hoisted(() => ({ getBalance: vi.fn(), logout: vi.fn() }))
vi.mock('@main/services/oauth/CherryInOAuthService', () => ({ gatewayOAuthService }))
import { xuelangRequestSchemas } from '@shared/ipc/schemas/xuelang'

import { xuelangHandlers } from '../xuelang'

describe('xuelangHandlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers only balance and logout for the gateway', () => {
    const routes = ['xuelang.get_balance', 'xuelang.logout']
    expect(Object.keys(xuelangHandlers).sort()).toEqual(routes)
    expect(Object.keys(xuelangRequestSchemas).sort()).toEqual(routes)
  })

  it.each(['xuelang.get_balance', 'xuelang.logout'] as const)(
    'requires an explicit Xuelang provider for %s',
    (route) => {
      const { input } = xuelangRequestSchemas[route]
      const apiHost = 'https://api.xuelanglm.com'
      expect(input.safeParse({ apiHost }).success).toBe(false)
      expect(input.safeParse({ apiHost, providerId: 'cherryin' }).success).toBe(false)
      expect(input.safeParse({ apiHost, providerId: 'xuelang' }).success).toBe(true)
    }
  )

  it('dispatches Xuelang balance and logout with its independent provider id', async () => {
    await xuelangHandlers['xuelang.get_balance'](
      { apiHost: 'https://api.xuelanglm.com', providerId: 'xuelang' },
      { senderId: 'w1' }
    )
    await xuelangHandlers['xuelang.logout'](
      { apiHost: 'https://api.xuelanglm.com', providerId: 'xuelang' },
      { senderId: 'w1' }
    )

    expect(gatewayOAuthService.getBalance).toHaveBeenCalledWith('https://api.xuelanglm.com', 'xuelang')
    expect(gatewayOAuthService.logout).toHaveBeenCalledWith('https://api.xuelanglm.com', 'xuelang')
  })
})
