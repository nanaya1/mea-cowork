import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ net: { fetch: vi.fn() } }))
vi.mock('@shared/utils/systemProviderId', () => ({
  SystemProviderIds: { cherryin: 'cherryin', xuelang: 'xuelang' }
}))

import { net } from 'electron'

import { OAuthServiceError } from '../../errors'
import { createGatewayOAuthProvider } from '../providers/cherryin'

// The gateway OAuth definition is one factory serving every gateway provider —
// CherryIN keeps its exact legacy endpoints, xuelang points at its own host.
describe('createGatewayOAuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('blocks legacy authorization even without an explicit host', () => {
    const def = createGatewayOAuthProvider('cherryin')
    expect(() => def.createClient({})).toThrow('雪浪工匠已禁用该服务商')
    expect(() => def.createClient({ oauthServer: 'https://open.cherryin.ai' })).toThrow('雪浪工匠已禁用该服务商')
  })
  it('builds the xuelang definition pointing at the xuelang host', () => {
    const def = createGatewayOAuthProvider('xuelang')

    expect(def.providerId).toBe('xuelang')
    expect(def.clientId).toBe('2a348c87-bae1-4756-a62f-b2e97200fd6d')
    expect(def.transport).toEqual({ type: 'deep-link', config: { redirectUri: 'meacowork://oauth/callback' } })

    const request = (
      def.createClient({}) as { createAuthorizationRequest: () => { authUrl: string } }
    ).createAuthorizationRequest()
    expect(request.authUrl).toContain('https://api.xuelanglm.com/oauth2/auth?')
    expect(request.authUrl).toContain('client_id=2a348c87-bae1-4756-a62f-b2e97200fd6d')
  })

  it('keeps production xuelang isolated from local configuration', () => {
    const def = createGatewayOAuthProvider('xuelang')
    const request = (
      def.createClient({}) as { createAuthorizationRequest: () => { authUrl: string } }
    ).createAuthorizationRequest()
    expect(request.authUrl).toContain('https://api.xuelanglm.com/oauth2/auth?')
    expect(request.authUrl).not.toContain('localhost')
  })

  it('ignores renderer host overrides for xuelang', () => {
    const def = createGatewayOAuthProvider('xuelang')
    const request = (
      def.createClient({ oauthServer: 'https://open.cherryin.ai', apiHost: 'https://open.cherryin.ai' }) as {
        createAuthorizationRequest: () => { authUrl: string }
      }
    ).createAuthorizationRequest()

    expect(request.authUrl).toContain('https://api.xuelanglm.com/oauth2/auth?')
  })

  it('rejects hosts outside the provider allowlist for CherryIN', () => {
    const def = createGatewayOAuthProvider('cherryin')
    expect(() => def.createClient({ oauthServer: 'https://api.xuelanglm.com' })).toThrow('雪浪工匠已禁用该服务商')
  })

  it('preserves gateway API error codes for renderer i18n mapping', async () => {
    vi.mocked(net.fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'NO_ACTIVE_SUBSCRIPTION' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      })
    )
    const def = createGatewayOAuthProvider('xuelang')

    const error = await def.provisionApiKeys?.('access-token', {}).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(OAuthServiceError)
    expect(error).toHaveProperty('code', 'NO_ACTIVE_SUBSCRIPTION')
  })
})
