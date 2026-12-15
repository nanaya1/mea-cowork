import { isEqual } from 'es-toolkit/compat'

import { application } from '@application'
import { loggerService } from '@logger'
import { listModels } from '@main/ai/provider/listModels'
import { BaseService, Injectable, Phase, ServicePhase } from '@main/core/lifecycle'
import { notifyDataApiDataChange } from '@main/data/dataApiDataChange'
import { modelService } from '@main/data/services/ModelService'
import type { CreateModelInput } from '@main/data/services/ModelService'
import { providerRegistryService } from '@main/data/services/ProviderRegistryService'
import { providerService } from '@main/data/services/ProviderService'
import { XUELANG_PROVIDER_ID } from '@shared/data/presets/xuelang'
import { parseUniqueModelId } from '@shared/data/types/model'
import { SystemProviderIds } from '@shared/utils/systemProviderId'

const logger = loggerService.withContext('CherryInModelSyncService')
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const LAST_ATTEMPT_KEY = 'cherryin.models.last_attempt_at'

@Injectable('CherryInModelSyncService')
@ServicePhase(Phase.WhenReady)
export class CherryInModelSyncService extends BaseService {
  private controller: AbortController | null = null
  private stopped = false

  protected onReady(): void {
    this.stopped = false
    const initial = setTimeout(() => {
      void this.check()
      this.registerInterval(() => this.check(), CHECK_INTERVAL_MS)
    }, 30_000)
    initial.unref()
    this.registerDisposable(() => clearTimeout(initial))
  }

  protected onStop(): void {
    this.stopped = true
    this.controller?.abort()
  }

  public async check(): Promise<void> {
    if (this.stopped || this.controller) return

    try {
      await this.syncProvider(this.getProvider(XUELANG_PROVIDER_ID), null, true)
    } catch (error) {
      this.logSyncFailure(XUELANG_PROVIDER_ID, error)
    }
    try {
      await this.syncProvider(this.getProvider(SystemProviderIds.cherryin), LAST_ATTEMPT_KEY, false)
    } catch (error) {
      this.logSyncFailure(SystemProviderIds.cherryin, error)
    }
    this.controller = null
  }

  private async syncProvider(
    provider: ReturnType<typeof providerService.list>[number] | undefined,
    cacheKey: typeof LAST_ATTEMPT_KEY | null,
    reconcileCatalog: boolean
  ): Promise<void> {
    if (!provider || this.stopped) return
    const currentModels = modelService.list({ providerId: provider.id })
    // CherryIN's existing job only refreshes endpoint metadata for models already selected locally.
    if (!reconcileCatalog && currentModels.length === 0) return

    const cache = application.get('CacheService')
    const now = Date.now()
    if (cacheKey) {
      const lastAttempt = cache.getPersist(cacheKey)
      if (lastAttempt !== null && now - lastAttempt < CHECK_INTERVAL_MS) return
      // Throttle failed pulls too, including across application restarts.
      cache.setPersist(cacheKey, now)
    }

    const controller = new AbortController()
    this.controller = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
    const { models } = await listModels(provider, signal, { throwOnError: true })
    if (signal.aborted || !isEqual(provider, this.getProvider(provider.id))) return

    if (reconcileCatalog) {
      // An empty response may be a temporary server issue; it is not an authoritative empty catalog.
      if (models.length === 0) return
      const remote = new Map(
        models.filter((model) => model.apiModelId && model.name?.trim()).map((model) => [model.apiModelId!, model])
      )
      if (remote.size === 0) return
      const resolvedModels = providerRegistryService.resolveModels(provider.id, [...remote.keys()])
      const resolvedById = new Map(resolvedModels.map((model) => [model.apiModelId ?? model.id, model]))

      const currentByModelId = new Map(currentModels.map((model) => [parseUniqueModelId(model.id).modelId, model]))
      const toAdd = [...remote.keys()]
        .filter((modelId) => !currentByModelId.has(modelId))
        .map((modelId): CreateModelInput => {
          const model = resolvedById.get(modelId)!
          const fetched = remote.get(modelId)!
          return {
            dto: {
              providerId: provider.id,
              modelId,
              name: model.name,
              group: model.group,
              capabilities: model.capabilities,
              inputModalities: model.inputModalities,
              outputModalities: model.outputModalities,
              endpointTypes: fetched.endpointTypes ?? model.endpointTypes,
              contextWindow: model.contextWindow,
              maxInputTokens: model.maxInputTokens,
              maxOutputTokens: model.maxOutputTokens,
              supportsStreaming: model.supportsStreaming
            },
            registryData: providerRegistryService.lookupModel(provider.id, modelId)
          }
        })

      const updates = currentModels.flatMap((existing) => {
        const modelId = parseUniqueModelId(existing.id).modelId
        const remoteModel = remote.get(modelId)
        const resolvedModel = resolvedById.get(modelId)
        const registryChanged =
          !!remoteModel &&
          !!resolvedModel?.presetModelId &&
          (
            [
              'name',
              'group',
              'capabilities',
              'inputModalities',
              'outputModalities',
              'contextWindow',
              'maxInputTokens',
              'maxOutputTokens',
              'supportsStreaming',
              'pricing'
            ] as const
          ).some((field) => !isEqual(existing[field], resolvedModel[field]))
        const patch = !remoteModel
          ? { isDeprecated: true, isHidden: true, isEnabled: false }
          : {
              isDeprecated: false,
              isEnabled: true,
              ...(remoteModel.endpointTypes?.length && !isEqual(existing.endpointTypes, remoteModel.endpointTypes)
                ? { endpointTypes: remoteModel.endpointTypes }
                : {}),
              ...(resolvedModel?.presetModelId
                ? {
                    name: resolvedModel.name,
                    group: resolvedModel.group,
                    capabilities: resolvedModel.capabilities,
                    inputModalities: resolvedModel.inputModalities,
                    outputModalities: resolvedModel.outputModalities,
                    contextWindow: resolvedModel.contextWindow,
                    maxInputTokens: resolvedModel.maxInputTokens,
                    maxOutputTokens: resolvedModel.maxOutputTokens,
                    supportsStreaming: resolvedModel.supportsStreaming,
                    pricing: resolvedModel.pricing
                  }
                : {})
            }
        if (
          remoteModel &&
          !existing.isDeprecated &&
          existing.isEnabled &&
          !registryChanged &&
          (!remoteModel.endpointTypes?.length || isEqual(existing.endpointTypes, remoteModel.endpointTypes))
        ) {
          return []
        }
        if (!remoteModel && existing.isDeprecated && existing.isHidden && !existing.isEnabled) return []
        return [{ providerId: provider.id, modelId, patch }]
      })
      if (toAdd.length > 0) modelService.create(toAdd)
      if (updates.length > 0) modelService.bulkUpdate(updates)
      if (toAdd.length > 0 || updates.length > 0) {
        notifyDataApiDataChange([{ endpoint: '/models', kind: 'projection' }, { endpoint: '/models/:uniqueModelId*' }])
      }
      logger.info('Synchronized Xuelang model catalog', { added: toAdd.length, updated: updates.length })
      return
    }

    const remote = new Map(
      models.filter((model) => model.endpointTypes?.length).map((model) => [model.apiModelId, model])
    )
    const updates = currentModels.flatMap((model) => {
      const modelId = parseUniqueModelId(model.id).modelId
      const endpointTypes = remote.get(modelId)?.endpointTypes
      if (!endpointTypes?.length || isEqual(model.endpointTypes, endpointTypes)) return []
      return [{ providerId: provider.id, modelId, patch: { endpointTypes } }]
    })
    if (updates.length === 0) return
    modelService.bulkUpdate(updates)
    notifyDataApiDataChange([{ endpoint: '/models', kind: 'projection' }, { endpoint: '/models/:uniqueModelId*' }])
    logger.info('Refreshed CherryIN model endpoints', { count: updates.length })
  }

  private getProvider(providerId: string) {
    return providerService
      .list({ enabled: true })
      .find((provider) => provider.id === providerId && provider.apiKeys.some((key) => key.isEnabled))
  }

  private logSyncFailure(providerId: string, error: unknown): void {
    if (!this.stopped) {
      logger.warn('Gateway model sync failed', {
        providerId,
        errorType: error instanceof Error ? error.name : typeof error
      })
    }
  }
}
