// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { MockCacheUtils, mockCacheService } from '@test-mocks/renderer/CacheService'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import zhCN from '../../i18n/locales/zh-cn.json'
import ToolboxPage from './ToolboxPage'

const products = [
  { code: 'custom', name: '雪浪虎符', description: zhCN['workspace.toolbox.products.hufu.description'] },
  { code: 'mdo', name: 'MDO', description: 'Details' }
]
vi.mock('@renderer/hooks/useToolbox', () => ({ useToolbox: () => ({ data: { scope: 'current', items: products } }) }))
vi.mock('@renderer/services/toast', () => ({ toast: { error: vi.fn() } }))
const navigation = vi.hoisted(() => ({ openTab: vi.fn(), request: vi.fn(), hasContext: true }))

vi.mock('@renderer/hooks/tab', () => ({
  useOptionalTabsContext: () => (navigation.hasContext ? { openTab: navigation.openTab } : null)
}))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: navigation.request } }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => zhCN[key as keyof typeof zhCN] ?? key })
}))

beforeEach(() => {
  navigation.request.mockResolvedValue(null)
  navigation.hasContext = true
  MockCacheUtils.resetMocks()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('ToolboxPage', () => {
  it('uses the server title and fresh URL for a dynamic product', async () => {
    navigation.request.mockResolvedValueOnce({ name: 'Fresh title', url: 'https://example.com/app' })
    render(<ToolboxPage />)
    expect(screen.getAllByRole('article')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: '打开 雪浪虎符' }))
    expect(navigation.request).toHaveBeenCalledWith('enterprise.toolbox.launch', {
      scope: 'current',
      code: 'custom',
      external: false
    })
    expect(navigation.openTab).toHaveBeenCalledWith(
      '/app/mini-app/toolbox-custom',
      expect.objectContaining({ title: 'Fresh title' })
    )
    expect(mockCacheService.getShared('mini_app.transient_descriptor.toolbox-custom')).toMatchObject({
      url: 'https://example.com/app'
    })
  })
  it('requests an explicit browser launch without creating a tab', async () => {
    render(<ToolboxPage />)
    await userEvent.click(
      within(screen.getByRole('article', { name: 'MDO' })).getByRole('button', { name: '在外部浏览器中打开' })
    )
    expect(navigation.request).toHaveBeenCalledWith('enterprise.toolbox.launch', {
      scope: 'current',
      code: 'mdo',
      external: true
    })
    expect(navigation.openTab).not.toHaveBeenCalled()
  })
  // Catches inaccessible truncated content, cross-card expansion and accidental browser launches.
  it('expands only the selected overflowing description and supports keyboard collapse', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60)
    const user = userEvent.setup()
    render(<ToolboxPage />)
    const card = screen.getByRole('article', { name: '雪浪虎符' })
    const expand = within(card).getByRole('button', { name: '展开' })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    await user.click(expand)
    expect(within(card).getByRole('button', { name: '折叠' })).toHaveAttribute('aria-expanded', 'true')
    const description = document.getElementById(expand.getAttribute('aria-controls')!)
    expect(description).toHaveTextContent(zhCN['workspace.toolbox.products.hufu.description'])
    expect(within(screen.getByRole('article', { name: 'MDO' })).getByRole('button', { name: '展开' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    await user.keyboard('{Enter}')
    expect(within(card).getByRole('button', { name: '展开' })).toHaveAttribute('aria-expanded', 'false')
    expect(navigation.request).not.toHaveBeenCalled()
    expect(navigation.openTab).not.toHaveBeenCalled()
  })

  // Catches unnecessary expand controls when all of the description already fits.
  it('does not offer expansion for descriptions that fit', () => {
    render(<ToolboxPage />)
    expect(screen.queryByRole('button', { name: '展开' })).not.toBeInTheDocument()
    expect(screen.getByText(zhCN['workspace.toolbox.products.hufu.description'])).toBeVisible()
  })
})
