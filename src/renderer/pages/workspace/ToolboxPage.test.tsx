// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { MockCacheUtils, mockCacheService } from '@test-mocks/renderer/CacheService'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import zhCN from '../../i18n/locales/zh-cn.json'
import ToolboxPage from './ToolboxPage'

const openExternal = vi.fn()
const navigation = vi.hoisted(() => ({ openTab: vi.fn(), request: vi.fn(), hasContext: true }))

vi.mock('@renderer/hooks/tab', () => ({
  useOptionalTabsContext: () => (navigation.hasContext ? { openTab: navigation.openTab } : null)
}))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: navigation.request } }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => zhCN[key as keyof typeof zhCN] ?? key })
}))

beforeEach(() => {
  Object.assign(window.api, { shell: { openExternal } })
  navigation.hasContext = true
  MockCacheUtils.resetMocks()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('ToolboxPage', () => {
  it('prevents launching MEO before an address is configured', async () => {
    const user = userEvent.setup()
    render(<ToolboxPage />)
    const card = screen.getByRole('article', { name: 'MEO' })
    const buttons = within(card).getAllByRole('button')
    const launch = buttons.find((button) => button.textContent?.includes(zhCN['agent.channels.comingSoon']))!
    expect(launch).toBeDisabled()
    const external = within(card).getByRole('button', { name: '在外部浏览器中打开' })
    expect(external).toBeDisabled()
    await user.click(launch)
    await user.click(external)
    expect(navigation.openTab).not.toHaveBeenCalled()
    expect(openExternal).not.toHaveBeenCalled()
  })

  // Catches product URL loss and accidental external launches during in-app navigation.
  it.each([
    ['雪浪虎符', 'https://xlos.xuelangyun.com/web/hufu/0'],
    ['AI应用搭建', 'https://xlos.xuelangyun.com/web/gonggong/0'],
    ['系统工程', 'https://xlos.xuelangyun.com/web/service/predict'],
    ['本体', 'http://121.36.244.169:30009/?open_in_browser=true#/auth/login'],
    ['MDO', 'http://mdo.xuelangyun.com/'],
    ['MetaM', 'http://metam.xuelangyun.com/'],
    ['RTO', 'http://rto.xuelangyun.com'],
    ['运维', 'https://mro.xuelangyun.com/'],
    ['数字孪生', 'https://metav.xuelangyun.com/metaV/']
  ])('opens %s in an internal mini-app tab using its unchanged URL', async (name, url) => {
    const user = userEvent.setup()
    render(<ToolboxPage />)
    const card = screen.getByRole('article', { name })
    await user.click(within(card).getByRole('button', { name: new RegExp(name) }))
    expect(navigation.openTab).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^\/app\/mini-app\/toolbox-/),
      expect.objectContaining({ title: name, metadata: { transientMiniApp: true } })
    )
    const appId = navigation.openTab.mock.calls[0][0].split('/').pop()
    expect(mockCacheService.getShared(`mini_app.transient_descriptor.${appId}`)).toMatchObject({ name, url })
    expect(openExternal).not.toHaveBeenCalled()
  })

  it('keeps an explicit external browser fallback without opening an internal tab', async () => {
    const user = userEvent.setup()
    render(<ToolboxPage />)
    const card = screen.getByRole('article', { name: '雪浪虎符' })
    await user.click(within(card).getByRole('button', { name: '在外部浏览器中打开' }))
    expect(openExternal).toHaveBeenCalledExactlyOnceWith('https://xlos.xuelangyun.com/web/hufu/0')
    expect(navigation.openTab).not.toHaveBeenCalled()
  })

  it('falls back to the external opener when no tab host is available', async () => {
    navigation.hasContext = false
    const user = userEvent.setup()
    render(<ToolboxPage />)
    await user.click(
      within(screen.getByRole('article', { name: '雪浪虎符' })).getByRole('button', { name: '打开 雪浪虎符' })
    )
    expect(navigation.request).toHaveBeenCalledWith(
      'system.shell.open_external_website',
      'https://xlos.xuelangyun.com/web/hufu/0'
    )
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
    expect(openExternal).not.toHaveBeenCalled()
    expect(navigation.openTab).not.toHaveBeenCalled()
  })

  // Catches unnecessary expand controls when all of the description already fits.
  it('does not offer expansion for descriptions that fit', () => {
    render(<ToolboxPage />)
    expect(screen.queryByRole('button', { name: '展开' })).not.toBeInTheDocument()
    expect(screen.getByText(zhCN['workspace.toolbox.products.hufu.description'])).toBeVisible()
  })
})
