import { isManagedCherryProviderId } from '@shared/data/presets/cherryai'
import { isBlockedCherryServiceUrl } from '@shared/utils/cherryServiceUrl'

/** Retired provider IDs remain in legacy profiles even when their endpoint was edited. */
export function assertModelServiceEnabled(providerId: string, baseUrl: string): void {
  if (isManagedCherryProviderId(providerId) || isBlockedCherryServiceUrl(baseUrl)) {
    throw new Error('雪浪工匠已禁用该模型服务')
  }
}
