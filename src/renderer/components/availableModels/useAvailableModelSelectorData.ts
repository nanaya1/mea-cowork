import { useCallback } from 'react'

import {
  useModelSelectorData,
  type ModelSelectorFilter,
  type UseModelSelectorDataOptions
} from '@renderer/components/ModelSelector'
import { isBlockedCherryProvider } from '@shared/utils/cherryServiceUrl'

export function useAvailableModelFilter(filter?: ModelSelectorFilter) {
  return useCallback<ModelSelectorFilter>(
    (model, provider) =>
      !isBlockedCherryProvider(model.providerId, provider?.presetProviderId) && (filter?.(model, provider) ?? true),
    [filter]
  )
}

export function useAvailableModelSelectorData({ filter, ...options }: UseModelSelectorDataOptions) {
  const availableFilter = useAvailableModelFilter(filter)
  return useModelSelectorData({ ...options, filter: availableFilter })
}
