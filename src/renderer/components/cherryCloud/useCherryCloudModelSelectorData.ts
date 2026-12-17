import { useCallback } from 'react'

import {
  useModelSelectorData,
  type ModelSelectorFilter,
  type UseModelSelectorDataOptions
} from '@renderer/components/ModelSelector'
import { isManagedCherryCloudModel } from '@shared/data/presets/cherryai'

export function useCherryCloudModelSelectorData({ filter, ...options }: UseModelSelectorDataOptions) {
  const localFilter = useCallback<ModelSelectorFilter>(
    (model, provider) => !isManagedCherryCloudModel(model.providerId) && (filter?.(model, provider) ?? true),
    [filter]
  )
  const data = useModelSelectorData({ ...options, filter: localFilter })
  return { ...data, cloudAvailabilityReady: true, cloudAvailabilityError: undefined }
}
