import { describe, expect, it } from 'vitest'

import models from '../../data/models.json'
import providerModels from '../../data/provider-models.json'
import { PROVIDERS } from '../providers'
import { ProviderModelIndex } from '../registry-index'
import { lookupRegistryModel } from '../registry-utils'
import { ModelListSchema } from '../schemas/model'
import { ProviderModelListSchema } from '../schemas/provider-models'

// 雪浪工匠 rides the MEA Cowork gateway stack (adapterFamily `meacowork`,
// aliased onto the cherryin runtime in aiCore): same four endpoints, different
// host. These tests pin that contract so a future edit cannot silently demote
// xuelang back to a plain openai-compatible provider.
describe('xuelang provider registry entry', () => {
  const provider = PROVIDERS.find((p) => p.id === 'xuelang')
  if (!provider) throw new Error('Missing provider: xuelang')

  it('serves the same four gateway endpoints as cherryin', () => {
    expect(Object.keys(provider.endpointConfigs ?? {}).sort()).toEqual(
      ['anthropic-messages', 'google-generate-content', 'openai-chat-completions', 'openai-responses'].sort()
    )
  })

  it.each(['anthropic-messages', 'google-generate-content', 'openai-responses', 'openai-chat-completions'] as const)(
    'routes %s through the meacowork adapterFamily',
    (endpoint) => {
      expect(provider.endpointConfigs?.[endpoint]?.adapterFamily).toBe('meacowork')
    }
  )

  it('points every endpoint at the xuelang gateway host', () => {
    for (const config of Object.values(provider.endpointConfigs ?? {})) {
      expect(config.baseUrl).toBe('https://api.xuelanglm.com/v1')
    }
  })

  it('defaults chat to openai-chat-completions with the openai-chat reasoning format', () => {
    expect(provider.defaultChatEndpoint).toBe('openai-chat-completions')
    expect(provider.endpointConfigs?.['openai-chat-completions']?.reasoningFormat?.type).toBe('openai-chat')
  })

  it('maps MEM-1.0-Flash to its own preset in both source and generated catalogs', () => {
    expect(provider.overrides).toContainEqual(
      expect.objectContaining({ apiModelId: 'MEM-1.0-Flash', modelId: 'mem-1-0-flash', name: 'MEM-1.0-Flash' })
    )
    const resolved = lookupRegistryModel(
      ModelListSchema.parse(models).models,
      ProviderModelListSchema.parse(providerModels).overrides,
      'xuelang',
      'MEM-1.0-Flash'
    )
    expect(resolved.registryOverride).toMatchObject({ apiModelId: 'MEM-1.0-Flash', modelId: 'mem-1-0-flash' })
    expect(resolved.presetModel).toMatchObject({
      id: 'mem-1-0-flash',
      ownedBy: 'xuelang',
      maxInputTokens: 1_000_000,
      capabilities: expect.arrayContaining(['function-call', 'reasoning']),
      inputModalities: ['text', 'image', 'video'],
      contextWindow: 1_000_000,
      maxOutputTokens: 131_072
    })
  })

  it('keeps serving the configured models in both editions', () => {
    expect(provider.availableInEditions).toEqual(['global', 'cn'])
    expect(provider.overrides?.map((o) => o.apiModelId)).toEqual([
      'MEM-1.0',
      'MEM-1.0-Flash',
      'Qwen3.8-27B',
      'chemindustry'
    ])
  })
})

it('resolves the canonical Qwen model and the MEM model independently of catalog order', () => {
  const rows = ProviderModelListSchema.parse(providerModels).overrides.filter((row) => row.providerId === 'xuelang')
  expect(rows.map((row) => row.apiModelId)).not.toContain('MEM-27B')
  for (const ordered of [rows, [...rows].reverse()]) {
    const index = new ProviderModelIndex(ordered)
    expect(index.findOverride('xuelang', 'qwen3-8-27b')?.apiModelId).toBe('Qwen3.8-27B')
    expect(index.findOverride('xuelang', 'MEM-1.0-Flash')?.apiModelId).toBe('MEM-1.0-Flash')
  }
})
