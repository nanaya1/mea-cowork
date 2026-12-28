import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@renderer/i18n/resolver'

import { UserAccountPanel } from '../UserAccountPanel'

vi.unmock('@cherrystudio/ui')

beforeEach(async () => {
  vi.clearAllMocks()
  MockUsePreferenceUtils.resetMocks()
  await i18n.changeLanguage('zh-CN')
})

describe('UserAccountPanel', () => {
  it('orders appearance, help and settings before the separate account action', () => {
    render(
      <UserAccountPanel>
        <button type="button">退出登录</button>
      </UserAccountPanel>
    )

    const labels = ['外观', '帮助', '设置', '退出登录']
    expect(
      screen
        .getAllByRole('button')
        .slice(1)
        .map((button) => labels.find((label) => button.textContent?.includes(label)))
    ).toEqual(labels)
    expect(screen.getByText('退出登录').parentElement).toHaveClass('border-t')
  })

  it('shows the signed-in account name over the migrated local nickname', () => {
    MockUsePreferenceUtils.setPreferenceValue('app.user.name', 'MEA local profile')
    render(<UserAccountPanel displayName="Alice Chen" />)

    expect(screen.getByRole('button', { name: '用户名' })).toHaveTextContent('Alice Chen')
    expect(screen.queryByText('MEA local profile')).not.toBeInTheDocument()
  })

  it('opens profile settings from the saved local nickname without requesting a cloud account', async () => {
    MockUsePreferenceUtils.setPreferenceValue('app.user.name', 'MEA local profile')
    render(<UserAccountPanel />)
    const user = userEvent.setup()

    const profile = screen.getByRole('button', { name: '用户名' })
    expect(profile).toHaveTextContent('MEA local profile')
    await user.click(profile)

    const request = vi.mocked(window.api.ipcApi.request)
    expect(request).toHaveBeenCalledWith('navigation.open_route_in_main', { path: '/settings/profile' })
    expect(request.mock.calls.filter(([route]) => route.startsWith('cherry_cloud.'))).toEqual([])
  })

  it('closes the entire account menu after selecting an appearance mode', async () => {
    function AccountMenu() {
      const [open, setOpen] = useState(true)
      return open ? (
        <UserAccountPanel onRequestClose={() => setOpen(false)} />
      ) : (
        <button type="button">Open account menu</button>
      )
    }
    const user = userEvent.setup()
    render(<AccountMenu />)

    await user.click(screen.getByRole('button', { name: '外观' }))
    await user.click(await screen.findByRole('menuitemradio', { name: '浅色', checked: false }))

    expect(screen.getByRole('button', { name: 'Open account menu' })).toBeVisible()
    expect(screen.queryByRole('button', { name: '用户名' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '外观' })).not.toBeInTheDocument()
  })
})
