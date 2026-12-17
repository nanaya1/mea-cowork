import * as z from 'zod'

import { isBlockedCherryServiceUrl } from '@shared/utils/cherryServiceUrl'

import { XUELANG_CONFIG } from './XuelangOAuthConfig'

const CHERRYIN_CONFIG = {
  CLIENT_ID: '2a348c87-bae1-4756-a62f-b2e97200fd6d',
  ALLOWED_HOSTS: [] as readonly string[],
  REDIRECT_URI: 'http://127.0.0.1:29873/oauth/callback',
  CALLBACK_PORT: 29873,
  CALLBACK_PATH: '/oauth/callback',
  SCOPES: 'openid profile email offline_access balance:read usage:read tokens:read tokens:write'
} as const

export const GATEWAY_OAUTH_CONFIGS = {
  cherryin: CHERRYIN_CONFIG,
  xuelang: XUELANG_CONFIG
} as const

export type GatewayProviderId = keyof typeof GATEWAY_OAUTH_CONFIGS

export const isGatewayProviderId = (providerId: string): providerId is GatewayProviderId =>
  Object.hasOwn(GATEWAY_OAUTH_CONFIGS, providerId)

export { CHERRYIN_CONFIG }

export function validateGatewayApiHost(providerId: GatewayProviderId, apiHost: string): void {
  if (!isGatewayProviderId(providerId) || providerId === 'cherryin' || isBlockedCherryServiceUrl(apiHost))
    throw new GatewayOAuthServiceError('雪浪工匠已禁用该服务商')
  if (!(GATEWAY_OAUTH_CONFIGS[providerId].ALLOWED_HOSTS as readonly string[]).includes(apiHost)) {
    throw new GatewayOAuthServiceError(`Unauthorized API host: ${apiHost}`)
  }
}

export class GatewayOAuthServiceError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
    public readonly code?: string
  ) {
    super(message)
    this.name = 'GatewayOAuthServiceError'
  }
}

const ApiKeyItemSchema = z
  .union([z.string(), z.object({ key: z.string() }), z.object({ token: z.string() })])
  .transform((item): string => {
    if (typeof item === 'string') return item
    if ('key' in item) return item.key
    return item.token
  })

export const ApiKeysResponseSchema = z
  .union([z.array(ApiKeyItemSchema), z.object({ data: z.array(ApiKeyItemSchema) })])
  .transform((data): string[] => (Array.isArray(data) ? data : data.data))
