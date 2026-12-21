import { mockUseQuery } from '@test-mocks/renderer/useDataApi'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AvailableModelSelector } from '../AvailableModelSelector'

vi.mock('@shared/utils/constants', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ENABLE_CHERRY_OFFICIAL_SERVICES: true
}))

vi.unmock('@cherrystudio/ui')
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => (key === 'settings.subscription.go_to_subscribe' ? 'Subscribe' : key) })
}))
const request = vi.mocked(window.api.ipcApi.request)
beforeEach(() => {
  vi.clearAllMocks()
  mockUseQuery.mockReturnValue({
    data: [],
    isLoading: false,
    isRefreshing: false,
    refetch: vi.fn(async () => undefined),
    mutate: vi.fn(async () => undefined)
  })
})

describe('AvailableModelSelector', () => {
  it('does not request retired services or offer subscriptions in an empty picker', () => {
    render(
      <AvailableModelSelector
        multiple={false}
        open
        onSelect={vi.fn()}
        trigger={<button type="button">Models</button>}
      />
    )
    expect(request.mock.calls.some(([route]) => route.startsWith('cherry_cloud.'))).toBe(false)
    expect(screen.queryByRole('button', { name: 'Subscribe' })).not.toBeInTheDocument()
  })
})
