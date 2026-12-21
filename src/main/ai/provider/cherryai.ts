import {
  isBlockedCherryProvider,
  isBlockedCherryServiceUrl,
  MODEL_SERVICE_DISABLED_MESSAGE
} from '@shared/utils/cherryServiceUrl'

/** Retired provider IDs remain in legacy profiles even when their endpoint was edited. */
export function assertModelServiceEnabled(providerId: string, baseUrl: string, presetId?: string): void {
  if (isBlockedCherryProvider(providerId, presetId) || isBlockedCherryServiceUrl(baseUrl)) {
    throw new Error(MODEL_SERVICE_DISABLED_MESSAGE)
  }
}
