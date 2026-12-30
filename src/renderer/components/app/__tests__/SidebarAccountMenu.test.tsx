import { act, fireEvent, render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarAccountMenu } from '../SidebarAccountMenu'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  show: vi.fn(),
  loading: vi.fn(() => 'sign-out'),
  info: vi.fn(),
  error: vi.fn()
}))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/hooks/useOrgAccountSession', () => ({
  useOrgAccountSession: () => ({
    status: null,
    loadState: 'ready',
    login: vi.fn(),
    logout: vi.fn(),
    isLoggingIn: false,
    isLoggingOut: false
  })
}))
vi.mock('@renderer/services/toast', () => ({ toast: mocks }))
vi.mock('../../UserPopup', () => ({ default: { show: mocks.show } }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

describe('SidebarAccountMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([false, true])('shows only the relevant profile action (signedIn=%s)', async (signedIn) => {
    mocks.request.mockResolvedValue({ signedIn })
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SidebarAccountMenu profile />
      </SWRConfig>
    )
    const login = 'settings.provider.org_service.login'
    const logout = 'settings.provider.org_service.logout'
    expect(await screen.findByRole('button', { name: signedIn ? logout : login })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: signedIn ? login : logout })).not.toBeInTheDocument()
  })
  it('opens the independent login popup from the guest account menu', async () => {
    mocks.request.mockResolvedValue({ signedIn: false })
    const close = vi.fn()
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SidebarAccountMenu close={close} />
      </SWRConfig>
    )
    const label = 'login'
    const action = await screen.findByRole('button', { name: `settings.provider.org_service.${label}` })
    expect(screen.queryByRole('button', { name: 'settings.provider.org_service.logout' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'settings.provider.org_service.edit_local_profile' })
    ).not.toBeInTheDocument()
    fireEvent.click(action)
    expect(close).toHaveBeenCalledOnce()
    expect(mocks.show).toHaveBeenLastCalledWith({ loginOnly: true })
  })

  it('keeps the logout confirmation and cancellation free of progress toasts', async () => {
    const result = Promise.withResolvers<string>()
    mocks.request.mockResolvedValueOnce({ signedIn: true }).mockReturnValueOnce(result.promise)
    const close = vi.fn()
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SidebarAccountMenu close={close} />
      </SWRConfig>
    )
    const logout = await screen.findByRole('button', { name: 'settings.provider.org_service.logout' })
    expect(screen.queryByRole('button', { name: 'settings.provider.org_service.login' })).not.toBeInTheDocument()
    fireEvent.click(logout)
    expect(close).toHaveBeenCalledOnce()
    expect(mocks.request).toHaveBeenLastCalledWith(
      'enterprise.personal.change_account',
      expect.objectContaining({
        credentials: null,
        confirmation: expect.objectContaining({ proceed: 'settings.provider.org_service.logout' })
      })
    )
    expect(mocks.loading).not.toHaveBeenCalled()
    await act(async () => result.resolve('cancelled'))
    expect(logout).toBeEnabled()
    expect(mocks.loading).not.toHaveBeenCalled()
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('keeps a single sign-out request pending across both account actions', async () => {
    const result = Promise.withResolvers<string>()
    mocks.request.mockResolvedValueOnce({ signedIn: true }).mockReturnValueOnce(result.promise)
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SidebarAccountMenu />
        <SidebarAccountMenu profile />
      </SWRConfig>
    )

    const actions = await screen.findAllByRole('button', { name: 'settings.provider.org_service.logout' })
    expect(actions).toHaveLength(2)
    fireEvent.click(actions[0])
    expect(actions[0]).toBeDisabled()
    expect(actions[1]).toBeDisabled()
    fireEvent.click(actions[1])
    expect(mocks.request.mock.calls.filter(([route]) => route === 'enterprise.personal.change_account')).toHaveLength(1)

    await act(async () => result.resolve('stop_failed'))
    expect(mocks.error).toHaveBeenCalledWith('settings.provider.org_service.logout_stop_failed')
    expect(actions[0]).toBeEnabled()
    expect(actions[1]).toBeEnabled()
  })

  it('treats a switch already in progress as informational', async () => {
    mocks.request.mockResolvedValueOnce({ signedIn: true }).mockResolvedValueOnce('busy')
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SidebarAccountMenu />
      </SWRConfig>
    )
    const action = await screen.findByRole('button', { name: 'settings.provider.org_service.logout' })
    await act(async () => fireEvent.click(action))
    expect(mocks.info).toHaveBeenCalledWith('settings.provider.org_service.logout_busy')
    expect(mocks.error).not.toHaveBeenCalled()
    expect(action).toBeEnabled()
  })
})
