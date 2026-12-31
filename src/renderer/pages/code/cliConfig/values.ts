import { createUniqueModelId, type UniqueModelId } from '@shared/data/types/model'
import type { ApiKeyEntry } from '@shared/data/types/provider'
import { CLI_API_GATEWAY_PROVIDER_NAME, isApiGatewayProviderId } from '@shared/types/codeCli'
import { sanitizeProviderName } from '@shared/utils/provider'

import { CLI_PROVIDER_PREFIXES, QWEN_ENV_KEYS } from './constants'

export { sanitizeProviderName }

/**
 * The provider-name segment MEA Cowork writes into CLI provider keys (`meacowork-<name>`) and
 * per-tool provider display fields. Real providers derive it from their sanitized display
 * name; the synthetic API gateway uses the fixed {@link CLI_API_GATEWAY_PROVIDER_NAME} so
 * the key is a clean `meacowork-gateway` instead of the `Cherry-` its localized title sanitizes to.
 */
export function cliProviderKeyName(provider: { id: string; name: string }): string {
  return isApiGatewayProviderId(provider.id)
    ? CLI_API_GATEWAY_PROVIDER_NAME
    : sanitizeProviderName(provider.name, provider.id)
}

/**
 * Non-throwing `createUniqueModelId` for render/event paths fed by user input
 * (raw config files, Claude detailed env values): empty parts or reserved
 * route characters yield `undefined` instead of a render-time throw.
 */
export function safeCreateUniqueModelId(providerId: string, modelId: string): UniqueModelId | undefined {
  try {
    return createUniqueModelId(providerId, modelId)
  } catch {
    return undefined
  }
}

export function firstApiKey(keys: ApiKeyEntry[] | undefined): string {
  return keys?.find((k) => k.isEnabled)?.key ?? ''
}

export function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? (value as Record<string, any>) : {}
}

/** Drop every key in `record` whose name matches any supplied prefix. */
export function omitKeysByPrefix<T>(record: Record<string, T>, ...prefixes: string[]): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => !prefixes.some((prefix) => key.startsWith(prefix)))
  )
}

/** Match only the two managed Qwen keys. */
export function isCherryManagedModel(item: unknown): boolean {
  return Boolean(
    item &&
    typeof item === 'object' &&
    typeof (item as any).envKey === 'string' &&
    QWEN_ENV_KEYS.includes((item as any).envKey)
  )
}

export function managedProviderPrefix(key: string | undefined): string | undefined {
  return CLI_PROVIDER_PREFIXES.find((prefix) => key?.startsWith(prefix))
}

export function findManagedProviderKey(providers: Record<string, any>): string | undefined {
  const keys = Object.keys(providers)
  for (const prefix of CLI_PROVIDER_PREFIXES) {
    const key = keys.find((candidate) => candidate.startsWith(prefix))
    if (key) return key
  }
  return undefined
}

/** Delete `target.features.goals`, dropping the whole `features` object if it becomes empty. */
export function dropFeatureGoalsIfEmpty(target: Record<string, any>): void {
  if (!target.features || typeof target.features !== 'object') return
  const features = { ...(target.features as Record<string, any>) }
  delete features.goals
  if (Object.keys(features).length === 0) delete target.features
  else target.features = features
}

/** Delete `target.security.auth.selectedType`, dropping `auth`/`security` when they become empty. */
export function dropSecurityAuthSelectedTypeIfEmpty(target: Record<string, any>): void {
  if (!target.security || typeof target.security !== 'object') return
  const security = { ...(target.security as Record<string, any>) }
  if (security.auth && typeof security.auth === 'object') {
    const auth = { ...(security.auth as Record<string, any>) }
    delete auth.selectedType
    if (Object.keys(auth).length === 0) delete security.auth
    else security.auth = auth
  }
  if (Object.keys(security).length === 0) delete target.security
  else target.security = security
}

export function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function normalizeUrl(value: string | undefined): string {
  return value ? value.trim().replace(/\/+$/, '') : ''
}
