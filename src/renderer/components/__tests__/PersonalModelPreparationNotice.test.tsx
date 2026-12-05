import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RendererIpc from '@renderer/ipc'

import { PersonalModelPreparationNotice } from '../PersonalModelPreparationNotice'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@renderer/ipc', async (importOriginal) => ({
  ...(await importOriginal<typeof RendererIpc>()),
  ipcApi: { request }
}))

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

// 回归首次登录的误导性缺Key提示，以及超时后无法主动恢复的问题。
describe('personal model preparation notice', () => {
  it('shows preparation while waiting and dismisses it after the models become ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let status = 'preparing'
    request.mockImplementation(async () => status)
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <PersonalModelPreparationNotice />
      </SWRConfig>
    )
    expect(await screen.findByRole('status')).toHaveTextContent('正在准备模型配置，就绪后将自动同步。')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    status = 'ready'
    await act(() => vi.advanceTimersByTimeAsync(1100))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(request.mock.calls.every(([route]) => route === 'enterprise.personal.model_setup_status')).toBe(true)
  })

  it('offers a new synchronization after timeout and removes the notice on recovery', async () => {
    const user = userEvent.setup()
    let status = 'preparing_timeout'
    request.mockImplementation(async (route) => {
      if (route === 'enterprise.personal.sync_models') {
        status = 'ready'
        return 1
      }
      return status
    })
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <PersonalModelPreparationNotice />
      </SWRConfig>
    )
    expect(await screen.findByRole('status')).toHaveTextContent('模型配置准备时间较长，请稍后重试同步。')
    await user.click(screen.getByRole('button'))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(request).toHaveBeenCalledWith('enterprise.personal.sync_models')
  })

  it('retains retry after a failed read instead of displaying a missing key message', async () => {
    const user = userEvent.setup()
    let status = 'preparing_timeout'
    request.mockImplementation(async (route) => {
      if (route === 'enterprise.personal.sync_models') {
        status = 'sync_failed'
        throw new Error('Service unavailable')
      }
      return status
    })
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <PersonalModelPreparationNotice />
      </SWRConfig>
    )
    await user.click(await screen.findByRole('button'))
    await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('模型配置准备时间较长'))
    expect(screen.getByRole('button')).toBeEnabled()
    expect(screen.queryByText('当前账号没有可同步的 API 密钥。')).not.toBeInTheDocument()
  })
})
