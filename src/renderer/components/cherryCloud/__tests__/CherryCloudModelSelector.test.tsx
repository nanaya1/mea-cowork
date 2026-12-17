import { mockUseQuery } from '@test-mocks/renderer/useDataApi'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CherryCloudModelSelector } from '../CherryCloudModelSelector'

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

describe('Cloud selector subscription entries', () => {
  it('keeps empty capability-only pickers free of unrelated marketing', () => {
    render(
      <CherryCloudModelSelector
        multiple={false}
        open

        onSelect={vi.fn()}
        trigger={<button type="button">Models</button>}
      />
    )
    expect(request).not.toHaveBeenCalledWith('cherry_cloud.public_plans.get')
    expect(screen.queryByRole('button', { name: 'Subscribe' })).not.toBeInTheDocument()
  })
})
