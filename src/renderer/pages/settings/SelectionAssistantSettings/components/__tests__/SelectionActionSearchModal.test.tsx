import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { openExternalWebsite } from '@renderer/services/website'

import SelectionActionSearchModal from '../SelectionActionSearchModal'

vi.mock('@renderer/services/website', () => ({ openExternalWebsite: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

it('opens the configured search URL with an encoded 雪浪工匠 sample query', async () => {
  render(
    <SelectionActionSearchModal
      isModalOpen
      currentAction={{
        id: 'search',
        name: 'Search',
        enabled: true,
        isBuiltIn: true,
        searchEngine: 'Example|https://example.com/search?q={{queryString}}'
      }}
      onOk={vi.fn()}
      onCancel={vi.fn()}
    />
  )

  fireEvent.click(await screen.findByRole('button', { name: 'selection.settings.search_modal.custom.test' }))
  expect(openExternalWebsite).toHaveBeenCalledWith('https://example.com/search?q=%E9%9B%AA%E6%B5%AA%E5%B7%A5%E5%8C%A0')
})
