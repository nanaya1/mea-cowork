import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { isManagedCherryAiProviderId, isManagedCherryCloudModel } from '@shared/data/presets/cherryai'
import type { Model } from '@shared/data/types/model'

export const CHERRY_CLOUD_AVAILABILITY_KEY = 'cherry-cloud/model-availability'

/**
 * Cherry Cloud's server-declared model availability, expressed in model-selector terms so no other
 * module needs to know about Cloud features. Agent pickers (`includeAgentOnlyModels`) follow the
 * server's `agent` list, every other picker its `general` list.
 */
export function useCherryCloudModelAvailability(enabled = true) {
  const { t } = useTranslation()
  void enabled
  return useMemo(() => {
    return {
      isAvailabilityReady: false,
      isAvailabilityLoading: false,
      availabilityError: undefined,
      availabilityFreshness: 'unknown' as const,
      scopeId: undefined,
      revision: undefined,
      amdActivationRequiredModels: [],
      signInRequiredModels: [],
      isAmdActivationRequired: () => false,
      isModelDelisted: () => false,
      isModelHidden: (_model: Pick<Model, 'id' | 'providerId'>, _includeAgentOnlyModels: boolean) => false,
      isModelEntitled: (model: Pick<Model, 'id' | 'providerId'>) => !isManagedCherryCloudModel(model.providerId),
      isModelLocked: (_model: Pick<Model, 'id' | 'providerId'>, _includeAgentOnlyModels: boolean) => false,
      isModelFree: (model: Pick<Model, 'id' | 'providerId'>) => isManagedCherryAiProviderId(model.providerId),
      isModelUnavailable: (_model: Pick<Model, 'id' | 'providerId'>) => false,
      getModelDescription: (model: Pick<Model, 'id' | 'providerId'>): string | undefined => {
        void model
        void t
        return undefined
      }
    }
  }, [t])
}
