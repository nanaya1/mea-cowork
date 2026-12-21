import { fetchFromDataSpace } from '@main/core/window/dataSpaceSession'
import { type SystemProviderId, SystemProviderIds } from '@shared/utils/systemProviderId'

import { OAuthServiceError, OAuthTransientError } from '../../errors'
import {
  ApiKeysResponseSchema,
  GATEWAY_OAUTH_CONFIGS,
  isGatewayProviderId,
  validateGatewayApiHost
} from '../../GatewayOAuthConfig'
import { PkceOAuthClient } from '../PkceOAuthClient'
import type { OAuthRuntimeProviderContext, OAuthRuntimeProviderDefinition } from '../types'

const API_KEYS_HTTP_TIMEOUT_MS = 30_000

export interface GatewayOAuthContext extends OAuthRuntimeProviderContext {
  oauthServer?: string
  apiHost?: string
}

export interface GatewaySignInResult {
  accountId: string | null
  apiKeys: string
}

async function fetchGatewayApiKeys(accessToken: string, apiHost: string): Promise<string> {
  const response = await fetchFromDataSpace(`${apiHost}/api/v1/oauth/tokens`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(API_KEYS_HTTP_TIMEOUT_MS)
  })

  if (!response.ok) {
    if (response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500) {
      throw new OAuthTransientError(`Failed to fetch API keys temporarily: ${response.status}`)
    }

    let code: string | undefined
    try {
      const body = (await response.clone().json()) as { code?: unknown; error?: { code?: unknown } }
      const candidate = body.code ?? body.error?.code
      if (typeof candidate === 'string') code = candidate
    } catch {
      // Keep the HTTP error when the provider returns a non-JSON body.
    }
    throw new OAuthServiceError(`Failed to fetch API keys: ${response.status}`, undefined, code)
  }

  const keysArray = ApiKeysResponseSchema.parse(await response.json())
  const apiKeys = keysArray.filter(Boolean).join(',')
  if (!apiKeys) {
    throw new OAuthServiceError('No API keys received')
  }
  return apiKeys
}

export function createGatewayOAuthProvider(providerId: SystemProviderId | string): OAuthRuntimeProviderDefinition {
  if (!isGatewayProviderId(providerId)) {
    throw new OAuthServiceError(`No gateway OAuth config for provider: ${providerId}`)
  }
  const config = GATEWAY_OAUTH_CONFIGS[providerId]
  const [oauthServer] = config.ALLOWED_HOSTS
  validateGatewayApiHost(providerId, oauthServer)
  const transport = { type: 'deep-link' as const, config: { redirectUri: config.REDIRECT_URI } }
  return {
    providerId,
    clientId: config.CLIENT_ID,
    transport,
    matchesSignInContext: () => true,
    createClient: () => {
      return new PkceOAuthClient({
        clientId: config.CLIENT_ID,
        authorizeUrl: `${oauthServer}/oauth2/auth`,
        tokenUrl: `${oauthServer}/oauth2/token`,
        redirectUri: config.REDIRECT_URI,
        scope: config.SCOPES,
        requireGatewayTokenResponse: true
      })
    },
    afterPersistTokens: async (tokenData) => {
      return { apiKeys: await fetchGatewayApiKeys(tokenData.access_token, oauthServer) }
    },
    provisionApiKeys: async (accessToken) => {
      return fetchGatewayApiKeys(accessToken, oauthServer)
    }
  } satisfies OAuthRuntimeProviderDefinition
}

export const xuelangOAuthProvider = createGatewayOAuthProvider(SystemProviderIds.xuelang)
