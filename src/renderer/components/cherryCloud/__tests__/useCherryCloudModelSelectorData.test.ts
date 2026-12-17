import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { useCherryCloudModelSelectorData } from '../useCherryCloudModelSelectorData'

const select = vi.hoisted(() => vi.fn())
vi.mock('@renderer/components/ModelSelector', () => ({ useModelSelectorData: select }))

it('excludes legacy subscription models while keeping provider filters', () => {
  renderHook(() => useCherryCloudModelSelectorData({ searchText: '', filter: (model) => model.isEnabled }))
  const { filter } = select.mock.calls[0][0]
  expect(filter({ providerId: 'cherryai-subscription', isEnabled: true })).toBe(false)
  expect(filter({ providerId: 'xuelang', isEnabled: true })).toBe(true)
  expect(filter({ providerId: 'deepseek', isEnabled: false })).toBe(false)
})
