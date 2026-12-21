import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { useAvailableModelSelectorData } from '../useAvailableModelSelectorData'

const select = vi.hoisted(() => vi.fn())
vi.mock('@renderer/components/ModelSelector', () => ({ useModelSelectorData: select }))

it('excludes legacy subscription models while keeping provider filters', () => {
  renderHook(() => useAvailableModelSelectorData({ searchText: '', filter: (model) => model.isEnabled }))
  const { filter } = select.mock.calls[0][0]
  for (const id of ['cherryai-subscription', 'cherryai', 'cherryin']) {
    expect(filter({ providerId: id, isEnabled: true })).toBe(false)
    expect(filter({ providerId: 'copy', isEnabled: true }, { id: 'copy', presetProviderId: id })).toBe(false)
  }
  expect(filter({ providerId: 'xuelang', isEnabled: true })).toBe(true)
  expect(filter({ providerId: 'deepseek', isEnabled: false })).toBe(false)
})

it('keeps custom providers and forwards caller filters only for eligible models', () => {
  const caller = vi.fn(() => true)
  const { rerender } = renderHook(() => useAvailableModelSelectorData({ searchText: 'chat', filter: caller }))
  const { filter } = select.mock.lastCall![0]
  const model = { providerId: 'custom' }
  expect(filter(model, { id: 'custom', presetProviderId: 'cherryin' })).toBe(false)
  expect(caller).not.toHaveBeenCalled()
  const provider = { id: 'custom', presetProviderId: 'openai' }
  expect(filter(model, provider)).toBe(true)
  expect(caller).toHaveBeenCalledWith(model, provider)
  rerender()
  expect(select.mock.lastCall![0]).toMatchObject({ filter, searchText: 'chat' })
})

it('allows regular models without a caller filter and blocks retired IDs even without metadata', () => {
  renderHook(() => useAvailableModelSelectorData({ searchText: '' }))
  const { filter } = select.mock.lastCall![0]
  expect(filter({ providerId: 'xuelang' })).toBe(true)
  expect(filter({ providerId: 'openai' })).toBe(true)
  expect(filter({ providerId: 'cherryai' })).toBe(false)
})
