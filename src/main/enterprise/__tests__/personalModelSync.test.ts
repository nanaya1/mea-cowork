import { resolve } from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import { MockMainPreferenceServiceUtils } from '@test-mocks/main/PreferenceService'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { knowledgeBaseTable } from '@data/db/schemas/knowledge'
import { userProviderTable } from '@data/db/schemas/userProvider'
import { modelService } from '@data/services/ModelService'
import { providerRegistryService } from '@data/services/ProviderRegistryService'
import { providerService } from '@data/services/ProviderService'
import { generateOrderKeyBetween } from '@data/services/utils/orderKey'

import { applyPersonalModelSnapshot } from '../personalModelSync'

vi.mock('@main/utils/appEdition', () => ({ getAppEdition: () => 'global' }))

const identity = { serverInstanceId: 'server', userId: '7' }
const assignment = {
  id: '42',
  name: 'Cowork',
  apiKey: 'test-assigned-key',
  defaultChatEndpoint: 'openai-responses',
  endpointConfigs: {
    'openai-responses': { baseUrl: 'https://gateway.example/v1' },
    'openai-chat-completions': { baseUrl: 'https://gateway.example/v1' }
  },
  models: [{ id: 'assigned-model', endpointTypes: ['openai-responses', 'openai-chat-completions'] }]
}
const snapshot = { ...identity, tenantId: '9', providers: [assignment] }

describe('personal Xuelang model sync', () => {
  const db = setupTestDatabase()

  beforeEach(() => {
    MockMainPreferenceServiceUtils.resetMocks()
    providerRegistryService.clearCache()
    vi.mocked(application.getPath).mockImplementation((key: string, filename?: string) =>
      key === 'feature.provider_registry.data' && filename
        ? resolve('packages/provider-registry/data', filename)
        : `/mock/${key}`
    )
    db.db
      .insert(userProviderTable)
      .values({
        providerId: 'xuelang',
        presetProviderId: 'xuelang',
        name: '雪浪工匠',
        orderKey: generateOrderKeyBetween(null, null),
        endpointConfigs: { 'openai-responses': { baseUrl: 'https://api.xuelanglm.com/v1' } },
        apiKeys: [{ id: 'local', key: 'test-local-key', isEnabled: true }]
      })
      .run()
  })

  it('replaces all local and assigned keys and clears keys and models on an empty snapshot', async () => {
    await expect(applyPersonalModelSnapshot(snapshot, identity)).resolves.toBe(1)
    expect(providerService.getApiKeys('xuelang')).toMatchObject([
      { id: 'cowork:9:42', key: 'test-assigned-key', isEnabled: true }
    ])
    expect(modelService.getByKey('xuelang', 'assigned-model').isEnabled).toBe(true)
    expect(providerService.getByProviderId('xuelang').endpointConfigs?.['openai-responses']?.baseUrl).toBe(
      'https://gateway.example/v1'
    )

    await applyPersonalModelSnapshot({ ...snapshot, providers: [{ ...assignment, apiKey: 'rotated-key' }] }, identity)
    expect(providerService.getApiKeys('xuelang')).toMatchObject([
      { id: 'cowork:9:42', key: 'rotated-key', isEnabled: true }
    ])

    await expect(applyPersonalModelSnapshot({ ...snapshot, providers: [] }, identity)).resolves.toBe(0)
    expect(providerService.getApiKeys('xuelang')).toEqual([])
    // expect(modelService.getByKey('xuelang', 'assigned-model').isEnabled).toBe(false)
    expect(modelService.list({ providerId: 'xuelang' })).toEqual([])
  })

  it('removes stale models including previously disabled rows and clears revoked defaults', async () => {
    modelService.create(['old', 'disabled'].map((modelId) => ({ dto: { providerId: 'xuelang', modelId } })))
    modelService.update('xuelang', 'disabled', { isEnabled: false })
    const preferences = application.get('PreferenceService')
    await preferences.set('feature.quick_assistant.model_id', 'xuelang::old')
    await preferences.set('feature.translate.model_id', 'xuelang::disabled')
    await applyPersonalModelSnapshot(snapshot, identity)
    expect(modelService.list({ providerId: 'xuelang' }).map(({ id }) => id)).toEqual(['xuelang::assigned-model'])
    expect(preferences.get('feature.quick_assistant.model_id')).toBeNull()
    expect(preferences.get('feature.translate.model_id')).toBeNull()
  })

  it('keeps a required knowledge reference without blocking removal of other revoked models', async () => {
    modelService.create(['embedding', 'old'].map((modelId) => ({ dto: { providerId: 'xuelang', modelId } })))
    db.db
      .insert(knowledgeBaseTable)
      .values({
        orderKey: 'a0',
        name: 'Docs',
        dimensions: 1536,
        embeddingModelId: 'xuelang::embedding',
        status: 'completed',
        chunkSize: 1024,
        chunkOverlap: 200
      })
      .run()
    await applyPersonalModelSnapshot({ ...snapshot, providers: [] }, identity)
    expect(modelService.list({ providerId: 'xuelang' })).toMatchObject([
      { id: 'xuelang::embedding', isEnabled: false, isHidden: true }
    ])
  })

  it('preserves credentials, model availability and the default while preparation is incomplete', async () => {
    await applyPersonalModelSnapshot({ ...snapshot, status: 'READY' }, identity)
    const preferences = application.get('PreferenceService')
    const keysBefore = providerService.getApiKeys('xuelang')
    const defaultBefore = preferences.get('chat.default_model_id')
    await expect(
      applyPersonalModelSnapshot({ ...snapshot, status: 'PREPARING', providers: [] }, identity)
    ).rejects.toThrow('still preparing')
    expect(providerService.getApiKeys('xuelang')).toEqual(keysBefore)
    expect(modelService.getByKey('xuelang', 'assigned-model').isEnabled).toBe(true)
    expect(preferences.get('chat.default_model_id')).toBe(defaultBefore)
    for (const status of ['UNKNOWN', null]) {
      await expect(applyPersonalModelSnapshot({ ...snapshot, status, providers: [] }, identity)).rejects.toThrow()
      expect(providerService.getApiKeys('xuelang')).toEqual(keysBefore)
    }
  })

  it('uses registry defaults for assigned models and preserves local tuning on refresh', async () => {
    const known = {
      ...snapshot,
      providers: [{ ...assignment, models: [{ id: 'gpt-5-mini', endpointTypes: ['openai-responses'] }] }]
    }
    await expect(applyPersonalModelSnapshot(known, identity)).resolves.toBe(1)
    expect(modelService.getByKey('xuelang', 'gpt-5-mini')).toMatchObject({
      presetModelId: 'gpt-5-mini',
      endpointTypes: ['openai-responses']
    })
    modelService.update('xuelang', 'gpt-5-mini', { contextWindow: 123_000, isHidden: true })
    await applyPersonalModelSnapshot(known, identity)
    expect(modelService.getByKey('xuelang', 'gpt-5-mini')).toMatchObject({
      contextWindow: 123_000,
      isHidden: true,
      isEnabled: true
    })
  })

  it.each([
    ['gpt-5-mini', false],
    ['gpt-5-mini', true],
    ['MEM-1.0-Flash', false],
    ['MEM-1.0-Flash', true]
  ] as const)('refreshes %s legacy capability defaults (explicit edit: %s)', async (modelId, explicit) => {
    modelService.create([
      {
        dto: {
          providerId: 'xuelang',
          modelId,
          name: 'My model',
          contextWindow: 123_000,
          ...(explicit ? { capabilities: [], inputModalities: [] } : {})
        }
      }
    ])
    const known = {
      ...snapshot,
      providers: [{ ...assignment, models: [{ id: modelId, endpointTypes: ['openai-responses'] }] }]
    }
    await applyPersonalModelSnapshot(known, identity)
    await applyPersonalModelSnapshot(known, identity)

    const model = modelService.getByKey('xuelang', modelId)
    expect(model).toMatchObject({ id: `xuelang::${modelId}`, name: 'My model', contextWindow: 123_000 })
    if (explicit) expect(model.capabilities).toEqual([])
    else expect(model.capabilities).toContain('function-call')
  })

  it('chooses in server order, preserves a usable default, and replaces or clears a revoked default', async () => {
    const preferences = application.get('PreferenceService')
    const sync = (ids: string[]) =>
      applyPersonalModelSnapshot(
        {
          ...snapshot,
          providers: [{ ...assignment, models: ids.map((id) => ({ id, endpointTypes: ['openai-responses'] })) }]
        },
        identity
      )

    await sync(['z-first', 'a-second'])
    expect(preferences.get('chat.default_model_id')).toBe('xuelang::z-first')

    await preferences.set('chat.default_model_id', 'xuelang::a-second')
    await sync(['z-first', 'a-second'])
    expect(preferences.get('chat.default_model_id')).toBe('xuelang::a-second')

    await sync(['z-first'])
    expect(preferences.get('chat.default_model_id')).toBe('xuelang::z-first')

    await applyPersonalModelSnapshot({ ...snapshot, providers: [] }, identity)
    expect(preferences.get('chat.default_model_id')).toBeNull()
  })

  it('keeps a usable default from another provider when Cowork returns no models', async () => {
    db.db
      .insert(userProviderTable)
      .values({ providerId: 'openai', name: 'OpenAI', orderKey: generateOrderKeyBetween(null, null), isEnabled: true })
      .run()
    modelService.create([{ dto: { providerId: 'openai', modelId: 'gpt-4o', endpointTypes: ['openai-responses'] } }])
    const preferences = application.get('PreferenceService')
    await preferences.set('chat.default_model_id', 'openai::gpt-4o')

    await applyPersonalModelSnapshot({ ...snapshot, providers: [] }, identity)
    expect(preferences.get('chat.default_model_id')).toBe('openai::gpt-4o')
  })

  it('keeps MEM-1.0 and Flash presets distinct after sync', async () => {
    const models = ['MEM-1.0', 'MEM-1.0-Flash'].map((id) => ({ id, endpointTypes: ['openai-responses' as const] }))
    await applyPersonalModelSnapshot({ ...snapshot, providers: [{ ...assignment, models }] }, identity)
    expect(modelService.getByKey('xuelang', 'MEM-1.0')).toMatchObject({
      apiModelId: 'MEM-1.0',
      presetModelId: 'mem-1-0',
      contextWindow: 1_000_000,
      maxOutputTokens: 131_072,
      inputModalities: ['text', 'image', 'video'],
      reasoning: { selectableEfforts: ['low', 'high', 'max'] }
    })
    expect(modelService.getByKey('xuelang', 'MEM-1.0-Flash')?.presetModelId).toBe('mem-1-0-flash')
  })

  it.each([false, true])('resolves MEM-1.0-Flash metadata after sync (legacy row: %s)', async (legacy) => {
    if (legacy) {
      modelService.create([{ dto: { providerId: 'xuelang', modelId: 'MEM-1.0-Flash', name: 'MEM-1.0-Flash' } }])
    }
    const known = {
      ...snapshot,
      providers: [{ ...assignment, models: [{ id: 'MEM-1.0-Flash', endpointTypes: ['openai-responses'] }] }]
    }
    await applyPersonalModelSnapshot(known, identity)
    await applyPersonalModelSnapshot(known, identity)

    const model = modelService.getByKey('xuelang', 'MEM-1.0-Flash')
    expect(model).toMatchObject({
      id: 'xuelang::MEM-1.0-Flash',
      apiModelId: 'MEM-1.0-Flash',
      presetModelId: 'mem-1-0-flash',
      capabilities: expect.arrayContaining(['reasoning', 'function-call']),
      inputModalities: ['text', 'image', 'video'],
      contextWindow: 1_000_000,
      maxInputTokens: 1_000_000,
      maxOutputTokens: 131_072,
      reasoning: { selectableEfforts: expect.arrayContaining(['low', 'medium']) }
    })
  })

  it('rejects different model permissions before updating the existing configuration', async () => {
    const other = { ...assignment, id: '43', models: [] }
    await expect(applyPersonalModelSnapshot({ ...snapshot, providers: [assignment, other] }, identity)).rejects.toThrow(
      'different model permissions'
    )
    expect(providerService.getApiKeys('xuelang', { enabled: true }).map(({ id }) => id)).toEqual(['local'])
  })
})
