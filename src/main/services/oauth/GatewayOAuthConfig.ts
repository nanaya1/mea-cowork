import * as z from 'zod'

import {
  isBlockedCherryProvider,
  isBlockedCherryServiceUrl,
  MODEL_SERVICE_DISABLED_MESSAGE
} from '@shared/utils/cherryServiceUrl'

import { XUELANG_CONFIG } from './XuelangOAuthConfig'

export const GATEWAY_OAUTH_CONFIGS = {
  xuelang: XUELANG_CONFIG
} as const

export type GatewayProviderId = keyof typeof GATEWAY_OAUTH_CONFIGS

export const isGatewayProviderId = (providerId: string): providerId is GatewayProviderId =>
  Object.hasOwn(GATEWAY_OAUTH_CONFIGS, providerId)

export function validateGatewayApiHost(providerId: string, apiHost: string): void {
  if (!isGatewayProviderId(providerId) || isBlockedCherryProvider(providerId) || isBlockedCherryServiceUrl(apiHost))
    throw new GatewayOAuthServiceError(MODEL_SERVICE_DISABLED_MESSAGE)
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
