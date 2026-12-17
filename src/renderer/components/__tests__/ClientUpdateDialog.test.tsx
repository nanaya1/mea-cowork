import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'

import { useIpcOn } from '@renderer/ipc'

import { ClientUpdateButton } from '../ClientUpdateButton'
import { ClientUpdateDialog } from '../ClientUpdateDialog'
import { SidebarFooter } from '../Sidebar/SidebarFooter'

vi.unmock('@cherrystudio/ui')
const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request }, useIpcOn: vi.fn() }))
vi.mock('@data/hooks/usePreference', () => ({ usePreference: () => [true, vi.fn()] }))
const initial = {
  revision: 1,
  phase: 'available',
  target: 'fixed',
  version: '2.2.4',
  size: 20,
  notes: '测试说明',
  automatic: true,
  required: false
}
afterEach(async () => {
  cleanup()
  // Radix FocusScope restores focus on the next timer tick, before jsdom is torn down.
  await new Promise((resolve) => setTimeout(resolve, 0))
})

beforeEach(() => {
  request.mockReset()
})
it('downloads a fixed package and offers installation and manual reveal', async () => {
  const user = userEvent.setup()
  request.mockResolvedValueOnce(initial).mockResolvedValue({ ...initial, revision: 2, phase: 'ready' })
  render(<ClientUpdateDialog />)
  await user.click(await screen.findByText('下载更新'))
  expect(request).toHaveBeenCalledWith('app.client_update', { action: 'download', target: 'fixed' })
  await user.click(await screen.findByText('打开所在文件夹'))
  expect(request).toHaveBeenCalledWith('app.client_update', { action: 'reveal', target: 'fixed' })
  await user.click(screen.getByText('立即安装'))
  expect(request).toHaveBeenLastCalledWith('app.client_update', { action: 'install', target: 'fixed' })
})
it('keeps the startup mandatory dialog open on escape', async () => {
  request.mockResolvedValue({ ...initial, required: true })
  render(<ClientUpdateDialog />)
  await waitFor(() => expect(screen.getByRole('dialog')).toBeVisible())
  expect(screen.queryByText('关闭')).toBeNull()
  await userEvent.setup().keyboard('{Escape}')
  expect(screen.getByRole('dialog')).toBeVisible()
  expect(screen.queryByLabelText('关闭更新提示')).toBeNull()
})

it('keeps the update actions outside the Electron drag region and cancels an active download', async () => {
  const user = userEvent.setup()
  request
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ ...initial, revision: 2, phase: 'downloading', received: 5 })
    .mockResolvedValueOnce({ ...initial, revision: 3 })
  render(<ClientUpdateDialog />)
  await user.click(await screen.findByText('下载更新'))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveClass('nodrag')
  expect(dialog).toHaveAttribute('data-client-update')
  await user.click(await screen.findByText('取消下载'))
  expect(request).toHaveBeenLastCalledWith('app.client_update', { action: 'cancel' })
  expect(await screen.findByText('下载更新')).toBeVisible()
})
it('closes the optional dialog without cancelling a background download', async () => {
  const user = userEvent.setup()
  request
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ ...initial, revision: 2, phase: 'downloading', received: 5 })
  render(<ClientUpdateDialog />)
  await user.click(await screen.findByText('下载更新'))
  await user.click(await screen.findByText('后台下载'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(request).toHaveBeenCalledTimes(2)
})

it('keeps the dismissed dialog closed after login and allows manual checks', async () => {
  const user = userEvent.setup()
  request.mockResolvedValueOnce(initial).mockResolvedValue({ ...initial, reminderDismissed: true })
  const login = render(<ClientUpdateDialog />)
  await user.click(await screen.findByText('关闭'))
  expect(request).toHaveBeenLastCalledWith('app.client_update', { action: 'dismiss', target: 'fixed' })
  login.unmount()
  render(<ClientUpdateDialog />)
  await act(async () => {
    await Promise.resolve()
  })
  expect(screen.queryByRole('dialog')).toBeNull()
  act(() => {
    window.dispatchEvent(new Event('mea-check-update'))
  })
  expect(await screen.findByRole('dialog')).toBeVisible()
})

it.each([
  ['available', '发现新版本 2.2.4'],
  ['downloading', '正在下载 45%'],
  ['ready', '更新已就绪，点击查看安装选项'],
  ['error', '更新失败，点击查看并重试']
])('opens the existing %s state without requesting a new check', async (phase, name) => {
  const user = userEvent.setup()
  request.mockResolvedValue({ ...initial, reminderDismissed: true, phase, received: 9 })
  render(
    <>
      <ClientUpdateDialog />
      <ClientUpdateButton />
    </>
  )
  const button = await screen.findByRole('button', { name })
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(button)
  expect(await screen.findByRole('dialog')).toBeVisible()
  expect(request).toHaveBeenCalledWith('app.client_update', { action: 'status' })
  expect(request).toHaveBeenCalledTimes(2)
})

it('opens once on verified background completion and allows deferring without installation', async () => {
  const user = userEvent.setup()
  const ready = { ...initial, revision: 3, phase: 'ready', installer: 'pkg' }
  request
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ ...initial, revision: 2, phase: 'downloading' })
    .mockResolvedValue({ ...ready, revision: 4, reminderDismissed: true })
  const view = render(<ClientUpdateDialog />)
  await user.click(await screen.findByText('下载更新'))
  await user.click(await screen.findByText('后台下载'))
  expect(screen.queryByRole('dialog')).toBeNull()
  const accept = vi.mocked(useIpcOn).mock.lastCall![1]
  act(() => accept(ready))
  expect(await screen.findByText('发现新版本 2.2.4，是否立即安装？')).toBeVisible()
  expect(screen.getByText('立即安装')).toBeVisible()
  await user.click(screen.getByText('稍后'))
  expect(request).toHaveBeenLastCalledWith('app.client_update', { action: 'dismiss_ready', target: 'fixed' })
  act(() => accept(ready))
  expect(screen.queryByRole('dialog')).toBeNull()
  view.unmount()
  render(<ClientUpdateDialog />)
  await act(async () => {
    await Promise.resolve()
  })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('uses the upstream layout and Markdown for enterprise notes and defers on close', async () => {
  const user = userEvent.setup()
  request.mockResolvedValue({ ...initial, phase: 'ready', notes: '**雪浪工匠**\n\n- [更新] 优化下载' })
  render(<ClientUpdateDialog />)
  const dialog = await screen.findByRole('dialog', { name: '更新提示' })
  expect(dialog).toHaveClass('sm:max-w-[720px]')
  expect(await screen.findByText('雪浪工匠')).toHaveClass('font-semibold')
  expect(screen.getByRole('listitem')).toHaveTextContent('优化下载')
  await user.click(screen.getByRole('button', { name: '关闭更新提示' }))
  expect(request).toHaveBeenLastCalledWith('app.client_update', { action: 'dismiss_ready', target: 'fixed' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it('keeps notifications accessible in the full sidebar during and after an update', async () => {
  const onNotificationsClick = vi.fn()
  request.mockResolvedValue(initial)
  render(
    <SidebarFooter
      layout="full"
      user={{
        name: '测试用户',
        action: (
          <>
            <ClientUpdateButton placement="top" />
            <button type="button" onClick={onNotificationsClick}>
              通知
            </button>
          </>
        )
      }}
    />
  )
  await screen.findByRole('button', { name: '发现新版本 2.2.4' })
  expect(screen.getByRole('button', { name: '通知' })).toBeEnabled()
  const accept = vi.mocked(useIpcOn).mock.lastCall![1]
  act(() => accept({ ...initial, revision: 2, phase: 'current', target: '' }))
  expect(screen.queryByRole('button', { name: '发现新版本 2.2.4' })).toBeNull()
  await userEvent.setup().click(screen.getByRole('button', { name: '通知' }))
  expect(onNotificationsClick).toHaveBeenCalledOnce()
})

it('shows the same determinate download progress in the button and dialog', async () => {
  const user = userEvent.setup()
  request.mockResolvedValue({ ...initial, phase: 'downloading', received: 9 })
  render(
    <>
      <ClientUpdateDialog />
      <ClientUpdateButton />
    </>
  )
  const button = await screen.findByRole('button', { name: '正在下载 45%' })
  expect(button.querySelector('circle[pathLength]')).toHaveAttribute('stroke-dashoffset', '55')
  expect(button.querySelector('.animate-spin')).toBeNull()
  await user.click(button)
  expect(await screen.findByRole('progressbar', { name: '下载进度' })).toHaveAttribute('value', '45')
  expect(screen.getByText('45%')).toBeVisible()
})
