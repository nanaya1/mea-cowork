import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@renderer/i18n/resolver'
import { oauthWithXuelang, provisionOAuthApiKeys } from '@renderer/services/oauth'
import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'

import XuelangOauth from '../ProviderSpecific/XuelangOauth'

const syncProviderModelsMock = vi.fn()
vi.mock('../hooks/useProviderModelSync', () => ({
  useProviderModelSync: () => ({ syncProviderModels: syncProviderModelsMock })
}))

const useProviderMock = vi.fn()
const ipcApiRequestMock = vi.fn()
const oauthWithXuelangMock = vi.mocked(oauthWithXuelang)
const provisionOAuthApiKeysMock = vi.mocked(provisionOAuthApiKeys)

vi.mock('@renderer/hooks/useProvider', () => ({
  useProvider: (...args: any[]) => useProviderMock(...args)
}))

vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    request: (...args: any[]) => ipcApiRequestMock(...args)
  }
}))

const DEFAULT_BALANCE = {
  balance: 128.5,
  profile: {
    displayName: 'Siin',
    username: 'siin',
    email: 'siin@gmail.com',
    group: 'Pro'
  }
}

vi.mock('@renderer/services/oauth', () => ({
  oauthWithXuelang: vi.fn(),
  provisionOAuthApiKeys: vi.fn()
}))

vi.mock('@cherrystudio/ui', async (importOriginal) => {
  const actual = await importOriginal<object>()

  return {
    ...actual,
    Skeleton: ({ className }: { className?: string }) => <div className={className} data-testid="skeleton" />
  }
})

vi.mock('@cherrystudio/ui/icons/providers', () => ({
  Xuelang: {
    Avatar: ({ size }: { size?: number }) => <div data-testid="xuelang-avatar">{size ?? 0}</div>
  }
}))

describe('XuelangOauth', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    vi.clearAllMocks()
    syncProviderModelsMock.mockReset().mockResolvedValue([])
    oauthWithXuelangMock.mockReset()
    provisionOAuthApiKeysMock.mockReset()
    ipcApiRequestMock.mockImplementation((route: string) => {
      if (route === 'xuelang.get_balance') return Promise.resolve(DEFAULT_BALANCE)
      if (route === 'oauth.has_token') return Promise.resolve(true)
      return Promise.resolve(undefined)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('offers Xuelang cancellation and a reminder after 60 seconds without accepting late keys', async () => {
    const addApiKey = vi.fn()
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: false },
      updateProvider: vi.fn(),
      addApiKey,
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) =>
      Promise.resolve(route === 'oauth.has_token' ? false : undefined)
    )
    oauthWithXuelangMock.mockImplementation(() => new Promise(() => {}))
    const user = userEvent.setup()
    render(<XuelangOauth providerId="xuelang" />)
    await waitFor(() => expect(ipcApiRequestMock).toHaveBeenCalledWith('oauth.has_token', { providerId: 'xuelang' }))
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: /授权|Authorize/i }))
    expect(screen.getByRole('button', { name: /取消|Cancel/i })).toBeEnabled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(screen.getByText(/尚未收到授权结果|No authorization result/i)).toBeInTheDocument()
    vi.useRealTimers()
    await user.click(screen.getByRole('button', { name: /取消|Cancel/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /授权|Authorize/i })).toBeEnabled())
    await act(async () => {
      await oauthWithXuelangMock.mock.calls[0][0]('late-key')
    })
    expect(addApiKey).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('stops subsequent Xuelang writes when cancelled during an API-key save', async () => {
    let release!: () => void
    const addApiKey = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        })
    )
    const updateProvider = vi.fn()
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: false },
      addApiKey,
      updateProvider,
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) =>
      Promise.resolve(route === 'oauth.has_token' ? false : undefined)
    )
    oauthWithXuelangMock.mockImplementation(async (save) => {
      await save('first,second')
      return 'first,second'
    })
    const user = userEvent.setup()
    render(<XuelangOauth providerId="xuelang" />)
    await waitFor(() => expect(ipcApiRequestMock).toHaveBeenCalledWith('oauth.has_token', { providerId: 'xuelang' }))
    await user.click(screen.getByRole('button', { name: /授权/ }))
    await waitFor(() => expect(addApiKey).toHaveBeenCalledWith('first', 'OAuth'))
    await user.click(screen.getByRole('button', { name: /取消/ }))
    await act(async () => {
      release()
    })
    expect(addApiKey).toHaveBeenCalledTimes(1)
    expect(updateProvider).not.toHaveBeenCalled()
    expect(syncProviderModelsMock).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /授权/ })).toBeEnabled()
  })

  it('ignores an unmounted Xuelang save without cancelling the background attempt', async () => {
    const addApiKey = vi.fn()
    const updateProvider = vi.fn()
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: false },
      addApiKey,
      updateProvider,
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockResolvedValue(false)
    oauthWithXuelangMock.mockImplementation(() => new Promise(() => {}))
    const view = render(<XuelangOauth providerId="xuelang" />)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /授权/ }))
    const [save, config] = oauthWithXuelangMock.mock.calls[0]
    view.unmount()
    await act(async () => {
      await save('late-key')
    })
    expect(config.signal?.aborted).toBe(false)
    expect(ipcApiRequestMock).not.toHaveBeenCalledWith('oauth.cancel_sign_in', expect.anything())
    expect(addApiKey).not.toHaveBeenCalled()
    expect(updateProvider).not.toHaveBeenCalled()
    expect(syncProviderModelsMock).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('keeps a newer Xuelang attempt pending when an older save returns', async () => {
    let release!: () => void
    const addApiKey = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        })
    )
    const updateProvider = vi.fn()
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: false },
      addApiKey,
      updateProvider,
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockResolvedValue(false)
    oauthWithXuelangMock.mockImplementationOnce(async (save) => {
      await save('old-first,old-second')
      return 'old'
    })
    oauthWithXuelangMock.mockImplementationOnce(() => new Promise(() => {}))
    render(<XuelangOauth providerId="xuelang" />)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /授权/ }))
    expect(addApiKey).toHaveBeenCalledWith('old-first', 'OAuth')
    fireEvent.click(screen.getByRole('button', { name: /取消/ }))
    fireEvent.click(screen.getByRole('button', { name: /授权/ }))
    expect(oauthWithXuelangMock).toHaveBeenCalledTimes(2)
    await act(async () => {
      release()
    })
    expect(addApiKey).toHaveBeenCalledTimes(1)
    expect(updateProvider).not.toHaveBeenCalled()
    expect(syncProviderModelsMock).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /授权/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /取消/ })).toBeEnabled()
  })

  it('ignores a late Xuelang balance response after a newer login starts', async () => {
    let release!: (balance: typeof DEFAULT_BALANCE) => void
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: false },
      addApiKey: vi.fn().mockResolvedValue(undefined),
      updateProvider: vi.fn().mockResolvedValue(undefined),
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) => {
      if (route === 'xuelang.get_balance')
        return new Promise((resolve) => {
          release = resolve
        })
      return Promise.resolve(false)
    })
    oauthWithXuelangMock.mockImplementationOnce(async (save) => {
      await save('old-key')
      return 'old-key'
    })
    oauthWithXuelangMock.mockImplementationOnce(() => new Promise(() => {}))
    render(<XuelangOauth providerId="xuelang" />)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /授权/ }))
    await waitFor(() =>
      expect(ipcApiRequestMock).toHaveBeenCalledWith('xuelang.get_balance', {
        apiHost: 'https://api.xuelanglm.com',
        providerId: 'xuelang'
      })
    )
    fireEvent.click(screen.getByRole('button', { name: /取消/ }))
    fireEvent.click(screen.getByRole('button', { name: /授权/ }))
    await act(async () => {
      release(DEFAULT_BALANCE)
    })
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /授权/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /取消/ })).toBeEnabled()
    expect(ipcApiRequestMock.mock.calls.filter(([route]) => route === 'oauth.has_token')).toHaveLength(1)
  })

  it('renders Xuelang with independent token, host, branding, i18n and no top-up', async () => {
    useProviderMock.mockReturnValue({
      provider: {
        id: 'xuelang',
        name: '雪浪工匠',
        apiKeys: [{ id: 'oauth-1', label: 'OAuth', isEnabled: true }],
        isEnabled: true
      },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey: vi.fn()
    })

    render(<XuelangOauth providerId="xuelang" />)

    await waitFor(() => {
      expect(ipcApiRequestMock).toHaveBeenCalledWith('oauth.has_token', { providerId: 'xuelang' })
      expect(ipcApiRequestMock).toHaveBeenCalledWith('xuelang.get_balance', {
        apiHost: 'https://api.xuelanglm.com',
        providerId: 'xuelang'
      })
    })
    expect(screen.getByTestId('xuelang-avatar')).toBeInTheDocument()
    expect(screen.getByText(/雪浪工匠|Xuelang/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /充值|Top Up/i })).not.toBeInTheDocument()
  })

  it('provisions missing Xuelang OAuth API keys from its existing token', async () => {
    const addApiKey = vi.fn().mockResolvedValue(undefined)
    const updateProvider = vi.fn().mockResolvedValue(undefined)
    provisionOAuthApiKeysMock.mockResolvedValue('managed-1,managed-2')
    useProviderMock.mockReturnValue({
      provider: {
        id: 'xuelang',
        name: '雪浪工匠',
        apiKeys: [{ id: 'manual-1', label: 'Manual', isEnabled: true }],
        isEnabled: true
      },
      updateProvider,
      addApiKey,
      deleteApiKey: vi.fn()
    })
    const user = userEvent.setup()

    render(<XuelangOauth providerId="xuelang" />)
    await user.click(await screen.findByRole('button', { name: /重新领取凭据|Recover credentials/i }))

    await waitFor(() => expect(syncProviderModelsMock).toHaveBeenCalledTimes(1))
    expect(provisionOAuthApiKeysMock).toHaveBeenCalledWith('xuelang')
    expect(addApiKey).toHaveBeenNthCalledWith(1, 'managed-1', 'OAuth')
    expect(addApiKey).toHaveBeenNthCalledWith(2, 'managed-2', 'OAuth')
    expect(updateProvider).toHaveBeenCalledWith({ isEnabled: true })
    expect(oauthWithXuelangMock).not.toHaveBeenCalled()
  })

  it('syncs models only after successful Xuelang authorization', async () => {
    const providerId = 'xuelang'
    let keysSaved = false
    let enabled = false
    useProviderMock.mockReturnValue({
      provider: { id: providerId, name: providerId, apiKeys: [], isEnabled: false },
      addApiKey: vi.fn(async () => {
        keysSaved = true
      }),
      updateProvider: vi.fn(async () => {
        enabled = true
      }),
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) =>
      Promise.resolve(route === 'oauth.has_token' ? false : DEFAULT_BALANCE)
    )
    syncProviderModelsMock.mockImplementation(async () => {
      expect(keysSaved).toBe(true)
      expect(enabled).toBe(true)
      return []
    })
    oauthWithXuelangMock.mockImplementation(async (save) => {
      await save('new-key')
      return 'new-key'
    })
    render(<XuelangOauth providerId={providerId} />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /授权|登录/ }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(i18n.t('auth.get_key_success')))
    expect(syncProviderModelsMock).toHaveBeenCalledTimes(1)
  })

  it('keeps Xuelang login successful when model sync fails and reports the separate failure', async () => {
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: false },
      addApiKey: vi.fn().mockResolvedValue(undefined),
      updateProvider: vi.fn().mockResolvedValue(undefined),
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) =>
      Promise.resolve(route === 'oauth.has_token' ? false : DEFAULT_BALANCE)
    )
    syncProviderModelsMock.mockRejectedValue(new Error('models unavailable'))
    oauthWithXuelangMock.mockImplementation(async (save) => {
      await save('new-key')
      return 'new-key'
    })
    render(<XuelangOauth providerId="xuelang" />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /授权/ }))
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(i18n.t('settings.models.manage.sync_pull_failed')))
    expect(toast.success).toHaveBeenCalledWith(i18n.t('auth.get_key_success'))
    expect(toast.error).not.toHaveBeenCalled()
    await expect(oauthWithXuelangMock.mock.results[0].value).resolves.toBe('new-key')
  })

  it('maps Xuelang provisioning error codes to dedicated i18n messages', async () => {
    provisionOAuthApiKeysMock.mockRejectedValue(
      Object.assign(new Error('subscription missing'), { code: 'NO_ACTIVE_SUBSCRIPTION' })
    )
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: true },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) =>
      route === 'oauth.has_token' ? Promise.resolve(true) : Promise.resolve(undefined)
    )
    const user = userEvent.setup()

    render(<XuelangOauth providerId="xuelang" />)
    await user.click(await screen.findByRole('button', { name: /重新领取凭据|Recover credentials/i }))

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(i18n.t('settings.provider.oauth.error_codes.NO_ACTIVE_SUBSCRIPTION'))
    )
  })

  it('keeps balance fetch failures quiet and shows the empty balance state', async () => {
    ipcApiRequestMock.mockImplementation((route: string) => {
      if (route === 'xuelang.get_balance') {
        return Promise.reject(new Error('Failed to get balance: HTTP 401 Unauthorized'))
      }
      if (route === 'oauth.has_token') return Promise.resolve(true)
      return Promise.resolve(undefined)
    })
    useProviderMock.mockReturnValue({
      provider: {
        id: 'xuelang',
        name: '雪浪工匠',
        apiKeys: [{ id: 'oauth-1', label: 'OAuth', isEnabled: true }],
        isEnabled: true
      },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey: vi.fn()
    })

    render(<XuelangOauth providerId="xuelang" />)

    await waitFor(() => {
      expect(ipcApiRequestMock).toHaveBeenCalledWith('xuelang.get_balance', {
        apiHost: 'https://api.xuelanglm.com',
        providerId: 'xuelang'
      })
    })
    expect(toast.error).not.toHaveBeenCalled()
    expect(screen.getByText('-')).toBeInTheDocument()
  })

  it('restores the login action and reports an OAuth failure', async () => {
    oauthWithXuelangMock.mockRejectedValueOnce(new Error('login failed'))
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: true },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) =>
      route === 'oauth.has_token' ? Promise.resolve(false) : Promise.resolve(undefined)
    )
    const user = userEvent.setup()

    render(<XuelangOauth providerId="xuelang" />)

    const loginButton = screen.getByRole('button', { name: /登录|授权/i })
    await user.click(loginButton)

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(loginButton).toBeEnabled()
    expect(screen.queryByRole('button', { name: /取消|Cancel/i })).not.toBeInTheDocument()
  })

  it('超时后使用已有登录超时文案并恢复雪浪登录按钮', async () => {
    oauthWithXuelangMock.mockRejectedValueOnce(new Error('OAuth flow timed out'))
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', apiKeys: [], isEnabled: true },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey: vi.fn()
    })
    ipcApiRequestMock.mockImplementation((route: string) =>
      route === 'oauth.has_token' ? Promise.resolve(false) : Promise.resolve(undefined)
    )
    const user = userEvent.setup()
    render(<XuelangOauth providerId="xuelang" />)
    const loginButton = screen.getByRole('button', { name: i18n.t('settings.provider.oauth.xuelang.login_button') })
    await user.click(loginButton)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(i18n.t('settings.provider.org_service.login_timeout')))
    expect(loginButton).toBeEnabled()
    expect(screen.queryByRole('button', { name: i18n.t('common.cancel') })).not.toBeInTheDocument()
  })

  it('logs Xuelang out through its independent provider session', async () => {
    const deleteApiKey = vi.fn().mockResolvedValue(undefined)
    useProviderMock.mockReturnValue({
      provider: {
        id: 'xuelang',
        name: '雪浪工匠',
        apiKeys: [{ id: 'oauth-xuelang', label: 'OAuth', isEnabled: true }],
        isEnabled: true
      },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey
    })

    render(<XuelangOauth providerId="xuelang" />)
    const logoutButton = await screen.findByRole('button', { name: /退出登录|Logout/i })
    await act(async () => {
      fireEvent.click(logoutButton)
    })

    await waitFor(() => expect(deleteApiKey).toHaveBeenCalledWith('oauth-xuelang'))
    expect(ipcApiRequestMock).toHaveBeenCalledWith('xuelang.logout', {
      apiHost: 'https://api.xuelanglm.com',
      providerId: 'xuelang'
    })
  })

  it('logs out and removes every OAuth-labelled key after confirmation', async () => {
    const deleteApiKey = vi.fn().mockResolvedValue(undefined)

    useProviderMock.mockReturnValue({
      provider: {
        id: 'xuelang',
        name: '雪浪工匠',
        apiKeys: [
          { id: 'oauth-1', label: 'OAuth', isEnabled: true },
          { id: 'oauth-2', label: 'OAuth', isEnabled: true },
          { id: 'manual-1', label: 'Manual', isEnabled: true }
        ],
        isEnabled: true
      },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey
    })

    render(<XuelangOauth providerId="xuelang" />)

    const logoutButton = await screen.findByRole('button', { name: /退出登录|Logout/i })
    // The global popup.confirm mock auto-invokes onOk (the "confirmed" path) and resolves true.
    await act(async () => {
      fireEvent.click(logoutButton)
    })

    expect(popup.confirm).toHaveBeenCalled()
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalled()
    })

    expect(ipcApiRequestMock).toHaveBeenCalledWith('xuelang.logout', {
      apiHost: 'https://api.xuelanglm.com',
      providerId: 'xuelang'
    })
    expect(ipcApiRequestMock).toHaveBeenCalledWith('oauth.has_token', { providerId: 'xuelang' })
    expect(deleteApiKey).toHaveBeenCalledTimes(2)
    expect(deleteApiKey).toHaveBeenNthCalledWith(1, 'oauth-1')
    expect(deleteApiKey).toHaveBeenNthCalledWith(2, 'oauth-2')
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('shows a warning instead of success when OAuth key cleanup partially fails', async () => {
    const deleteApiKey = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('delete failed'))

    useProviderMock.mockReturnValue({
      provider: {
        id: 'xuelang',
        name: '雪浪工匠',
        apiKeys: [
          { id: 'oauth-1', label: 'OAuth', isEnabled: true },
          { id: 'oauth-2', label: 'OAuth', isEnabled: true }
        ],
        isEnabled: true
      },
      updateProvider: vi.fn(),
      addApiKey: vi.fn(),
      deleteApiKey
    })

    render(<XuelangOauth providerId="xuelang" />)

    const logoutButton = await screen.findByRole('button', { name: /退出登录|Logout/i })
    // The global popup.confirm mock auto-invokes onOk (the "confirmed" path) and resolves true.
    await act(async () => {
      fireEvent.click(logoutButton)
    })

    await waitFor(() => {
      expect(toast.warning).toHaveBeenCalled()
    })
    expect(deleteApiKey).toHaveBeenCalledTimes(2)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('does not expose OAuth or query tokens for legacy CherryIN providers', () => {
    useProviderMock.mockReturnValue({ provider: { id: 'cherryin', apiKeys: [] } })
    const { container } = render(<XuelangOauth providerId="cherryin" />)
    expect(container).toBeEmptyDOMElement()
    expect(ipcApiRequestMock).not.toHaveBeenCalled()
  })
})
