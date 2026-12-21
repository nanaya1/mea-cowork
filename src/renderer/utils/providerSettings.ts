import { LOCAL_EMBEDDING_PROVIDER_ID } from '@shared/data/presets/localEmbedding'
import type { Provider } from '@shared/data/types/provider'
import { isBlockedCherryProvider } from '@shared/utils/cherryServiceUrl'
import { isCherryAIProvider, matchesPreset } from '@shared/utils/provider'

const VISIBLE_PRESET_PROVIDER_IDS = ['xuelang', 'deepseek', 'zhipu', 'dashscope']

export function isProviderVisibleInMea(provider: Pick<Provider, 'id' | 'presetProviderId'>): boolean {
  return !isBlockedCherryProvider(provider.id, provider.presetProviderId)
}

export function isProviderSettingsListVisibleProvider(provider: Provider): boolean {
  // The local embedding provider is download-managed, so exposing generic
  // edit/disable/delete controls would bypass its weight lifecycle checks.
  if (
    !isProviderVisibleInMea(provider) ||
    isCherryAIProvider(provider) ||
    provider.id === LOCAL_EMBEDDING_PROVIDER_ID
  ) {
    return false
  }
  // Xuelang build: only whitelisted presets are listed; user-created
  // providers (no preset linkage) stay visible.
  return provider.presetProviderId == null || VISIBLE_PRESET_PROVIDER_IDS.some((id) => matchesPreset(provider, id))
}
