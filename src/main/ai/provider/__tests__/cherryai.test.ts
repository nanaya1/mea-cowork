import { describe, expect, it } from 'vitest'

import { CHERRY_CLOUD_PROVIDER_ID, CHERRYAI_PROVIDER_ID } from '@shared/data/presets/cherryai'

import { assertModelServiceEnabled } from '../cherryai'

describe('assertModelServiceEnabled', () => {
  it.each([CHERRYAI_PROVIDER_ID, CHERRY_CLOUD_PROVIDER_ID])('rejects %s even with a custom endpoint', (id) => {
    expect(() => assertModelServiceEnabled(id, 'https://gateway.example/v1')).toThrow('MEA Cowork 已禁用该模型服务')
  })

  it.each([CHERRYAI_PROVIDER_ID, CHERRY_CLOUD_PROVIDER_ID, 'cherryin'])('blocks %s preset copies', (preset) => {
    expect(() => assertModelServiceEnabled('custom', 'https://gateway.example/v1', preset)).toThrow()
  })

  it('blocks CherryIN even on a custom endpoint', () => {
    expect(() => assertModelServiceEnabled('cherryin', 'https://gateway.example/v1')).toThrow()
  })

  it('allows unrelated providers on a custom endpoint', () => {
    expect(() => assertModelServiceEnabled('openai', 'https://gateway.example/v1')).not.toThrow()
  })
})
