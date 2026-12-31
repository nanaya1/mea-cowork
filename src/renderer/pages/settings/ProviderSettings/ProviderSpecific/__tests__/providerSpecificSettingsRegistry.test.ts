import { describe, expect, it } from 'vitest'

import type { Provider } from '@shared/data/types/provider'

import { PROVIDER_SPECIFIC_SETTINGS_REGISTRY, type ProviderSpecificContext } from '../providerSpecificSettingsRegistry'

const showsAccountPanel = (provider: Pick<Provider, 'id' | 'apiKeys'>) => {
  const entry = PROVIDER_SPECIFIC_SETTINGS_REGISTRY.beforeAuth.find(({ key }) => key === 'oauth')!
  return entry.when({ provider } as ProviderSpecificContext)
}

describe('API key provider account panels', () => {
  it.each(['silicon', '302ai', 'aionly', 'ppio', 'aihubmix', 'tokendance'])(
    'requires manual credentials for %s and retains billing after a key is enabled',
    (id) => {
      expect(showsAccountPanel({ id, apiKeys: [] })).toBe(false)
      expect(showsAccountPanel({ id, apiKeys: [{ id: 'manual-key', isEnabled: true }] })).toBe(true)
      expect(showsAccountPanel({ id, apiKeys: [{ id: 'disabled-key', isEnabled: false }] })).toBe(false)
    }
  )
})
