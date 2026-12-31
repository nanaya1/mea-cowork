import { createUniqueModelId } from '@shared/data/types/model'

// Historical database and backup identities only. Never use these IDs as runtime defaults.
export const CHERRYAI_PROVIDER_ID = 'cherryai' as const
// 保留常量名与 providerId 兼容迁移；值仅用于隐藏的遗留供应商行。
export const CHERRYAI_PROVIDER_NAME = 'AI Service' as const
export const CHERRY_CLOUD_PROVIDER_NAME = 'Cloud Service' as const
export const CHERRY_CLOUD_PROVIDER_ID = 'cherryai-subscription' as const
export const CHERRYAI_DEFAULT_MODEL_ID = 'qwen' as const
export const CHERRYAI_DEFAULT_UNIQUE_MODEL_ID = createUniqueModelId(CHERRYAI_PROVIDER_ID, CHERRYAI_DEFAULT_MODEL_ID)

export function isManagedCherryAiProviderId(providerId: string): boolean {
  return providerId === CHERRYAI_PROVIDER_ID
}

export function isManagedCherryProviderId(providerId: string): boolean {
  return isManagedCherryAiProviderId(providerId) || providerId === CHERRY_CLOUD_PROVIDER_ID
}

export function isManagedCherryAiDefaultModel(providerId: string, modelId: string): boolean {
  return providerId === CHERRYAI_PROVIDER_ID && modelId === CHERRYAI_DEFAULT_MODEL_ID
}

export function isManagedCherryCloudModel(providerId: string): boolean {
  return providerId === CHERRY_CLOUD_PROVIDER_ID
}
