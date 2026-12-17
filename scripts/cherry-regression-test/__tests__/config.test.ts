import { readFileSync } from 'node:fs'

import { parse } from 'yaml'

import { getSensitiveConfigValues, loadTestConfig, REQUIRED_CONFIG } from '../config'

describe('regression test configuration', () => {
  const validEnv = {
    MEACOWORK_TEST_CUSTOM_PROVIDER_BASE_URL: 'https://gateway.example.test/v1',
    MEACOWORK_TEST_CUSTOM_PROVIDER_ANTHROPIC_BASE_URL: ' https://anthropic.example.test ',
    MEACOWORK_TEST_CUSTOM_PROVIDER_API_KEY: 'provider-secret',
    MEACOWORK_TEST_CUSTOM_PROVIDER_CHAT_MODEL: 'Qwen/Qwen3.6-27B',
    MEACOWORK_TEST_CUSTOM_PROVIDER_EMBEDDING_BASE_URL: 'https://embedding.example.test/v1',
    MEACOWORK_TEST_CUSTOM_PROVIDER_EMBEDDING_API_KEY: 'embedding-secret',
    MEACOWORK_TEST_CUSTOM_PROVIDER_EMBEDDING_MODEL: 'text-embedding-test'
  }

  it('requires a separate Anthropic URL instead of reusing the OpenAI URL', () => {
    expect(() => loadTestConfig({ ...validEnv, MEACOWORK_TEST_CUSTOM_PROVIDER_ANTHROPIC_BASE_URL: undefined })).toThrow(
      'Missing regression test configuration: MEACOWORK_TEST_CUSTOM_PROVIDER_ANTHROPIC_BASE_URL'
    )
  })

  it('loads provider-scoped values for Playwright', () => {
    const config = loadTestConfig(validEnv)

    expect(config.customProvider).toEqual({
      baseUrl: 'https://gateway.example.test/v1',
      anthropicBaseUrl: 'https://anthropic.example.test',
      apiKey: 'provider-secret',
      chatModel: 'Qwen/Qwen3.6-27B'
    })
    expect(config.customEmbeddingProvider).toEqual({
      apiKey: 'embedding-secret',
      baseUrl: 'https://embedding.example.test/v1',
      model: 'text-embedding-test'
    })
    expect(config.customProvider.apiKey).toBe('provider-secret')
    expect(config.customEmbeddingProvider.apiKey).toBe('embedding-secret')
    expect(getSensitiveConfigValues(config)).toEqual(['provider-secret', 'embedding-secret'])
  })

  it('fails before application launch when any required value is blank', () => {
    expect(() =>
      loadTestConfig({
        ...validEnv,
        MEACOWORK_TEST_CUSTOM_PROVIDER_CHAT_MODEL: '   ',
        MEACOWORK_TEST_CUSTOM_PROVIDER_EMBEDDING_API_KEY: undefined
      })
    ).toThrow(
      'Missing regression test configuration: MEACOWORK_TEST_CUSTOM_PROVIDER_CHAT_MODEL, MEACOWORK_TEST_CUSTOM_PROVIDER_EMBEDDING_API_KEY'
    )
  })

  it.each([
    'MEACOWORK_TEST_CUSTOM_PROVIDER_BASE_URL',
    'MEACOWORK_TEST_CUSTOM_PROVIDER_ANTHROPIC_BASE_URL',
    'MEACOWORK_TEST_CUSTOM_PROVIDER_EMBEDDING_BASE_URL'
  ])('validates %s before application launch', (name) => {
    expect(() =>
      loadTestConfig({
        ...validEnv,
        [name]: 'not-a-url'
      })
    ).toThrow(`${name} must be an absolute URL`)
  })
})

it('maps legacy CI variables and secrets only as fallbacks for the current provider settings', () => {
  const workflow = parse(readFileSync('.github/workflows/cherry-regression-test.yml', 'utf8'))
  const steps = workflow.jobs.test.steps as Array<{ name: string; env?: Record<string, string>; run?: string }>
  const step = (name: string) => steps.find((entry) => entry.name === name)
  const prepare = step('Prepare end-to-end test configuration')
  for (const key of REQUIRED_CONFIG) {
    const source = key.endsWith('_API_KEY') ? 'secrets' : 'vars'
    const legacy = key.replace(/^MEACOWORK_/, 'CHERRY_')
    const mapping = `\${{ ${source}.${key} || ${source}.${legacy} }}`
    expect(step('Validate test configuration')?.env?.[key]).toBe(mapping)
    expect(prepare?.env?.[key]).toBe(mapping)
    expect(prepare?.run).toContain(key)
    expect(step('Clear end-to-end test configuration')?.run).toContain(key)
    if (source === 'secrets') expect(step('Generate platform report')?.env?.[key]).toBe(mapping)
  }
})
