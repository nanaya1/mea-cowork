import { describe, expect, it } from 'vitest'

import { XUELANG_API_HOST } from '@shared/utils/constants'

import { GATEWAY_OAUTH_CONFIGS } from '../CherryInOAuthConfig'

describe('GATEWAY_OAUTH_CONFIGS', () => {
  it('keeps the legacy contract without allowing any CherryIN hosts', () => {
    const config = GATEWAY_OAUTH_CONFIGS.cherryin

    expect(config.CLIENT_ID).toBe('2a348c87-bae1-4756-a62f-b2e97200fd6d')
    expect(config.ALLOWED_HOSTS).toEqual([])
    expect(config.REDIRECT_URI).toBe('http://127.0.0.1:29873/oauth/callback')
    expect(config.SCOPES).toBe('openid profile email offline_access balance:read usage:read tokens:read tokens:write')
  })

  it('registers the xuelang gateway behind its current host', () => {
    const config = GATEWAY_OAUTH_CONFIGS.xuelang

    expect(config.CLIENT_ID).toBe('2a348c87-bae1-4756-a62f-b2e97200fd6d')
    expect(config.REDIRECT_URI).toBe('meacowork://oauth/callback')
    expect(config.SCOPES).toBe('profile email offline_access balance:read usage:read tokens:read tokens:write')
    expect(config.ALLOWED_HOSTS).toEqual([XUELANG_API_HOST])
  })
})
