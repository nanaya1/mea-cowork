import { describe, expect, it } from 'vitest'

import {
  formatPersonalMemoryContext,
  getEffectivePersonalMemories,
  isEngineerAgentConfiguration,
  normalizePersonalMemoryStore
} from '../personalMemory'

describe('personal memory', () => {
  it('merges enabled global and engineer-specific memories by default', () => {
    const store = normalizePersonalMemoryStore({
      global: [{ id: 'g', text: 'Use millimeters', kind: 'preference', enabled: true }],
      engineers: {
        'engineer-a': {
          items: [
            { id: 'a', text: 'Keep source row numbers', kind: 'method', enabled: true },
            { id: 'paused', text: 'Ignore this', kind: 'term', enabled: false }
          ]
        }
      }
    })

    expect(getEffectivePersonalMemories(store, 'engineer-a').map((item) => item.id)).toEqual(['g', 'a'])
  })

  it('excludes global memories when an engineer disables inheritance', () => {
    const store = normalizePersonalMemoryStore({
      global: [{ id: 'g', text: 'Global', kind: 'preference' }],
      engineers: { 'engineer-a': { useGlobal: false, items: [{ id: 'a', text: 'Local', kind: 'method' }] } }
    })

    expect(getEffectivePersonalMemories(store, 'engineer-a').map((item) => item.id)).toEqual(['a'])
  })

  it('renders a prompt section without exposing disabled records', () => {
    const store = normalizePersonalMemoryStore({
      global: [
        { id: 'active', text: 'Use MPa', kind: 'term', enabled: true },
        { id: 'disabled', text: 'Do not include', kind: 'preference', enabled: false }
      ]
    })

    const context = formatPersonalMemoryContext(getEffectivePersonalMemories(store, 'engineer-a'))
    expect(context).toContain('Use MPa')
    expect(context).not.toContain('Do not include')
  })

  it('enables personal memory only for agents carrying engineer metadata', () => {
    expect(isEngineerAgentConfiguration({ engineer: { source: 'official' } })).toBe(true)
    expect(isEngineerAgentConfiguration({ builtin_role: 'assistant' })).toBe(false)
    expect(isEngineerAgentConfiguration(undefined)).toBe(false)
  })
})
