// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, options?: { defaultValue?: string }) =>
      options?.defaultValue ?? { 'common.cancel': '取消' }[_key] ?? _key
  })
}))

import { EngineerConnectionQueueDialog } from './EngineerRecruitDialogs'

afterEach(() => cleanup())

describe('EngineerConnectionQueueDialog', () => {
  it('invokes connect for the current connector', async () => {
    const user = userEvent.setup()
    const onConnect = vi.fn()
    render(
      <EngineerConnectionQueueDialog
        queue={{ agentId: 'agent', servers: [{ id: 'one', name: '图纸检索' } as any], index: 0 }}
        onConnect={onConnect}
        onSkip={vi.fn()}
        onOpenChange={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: '连接并继续' }))
    expect(onConnect).toHaveBeenCalledOnce()
  })

  it('shows retry after an error and keeps the current connector', async () => {
    const user = userEvent.setup()
    const onConnect = vi.fn()
    render(
      <EngineerConnectionQueueDialog
        queue={{ agentId: 'agent', servers: [{ id: 'one', name: '图纸检索' } as any], index: 0 }}
        error="授权失败"
        onConnect={onConnect}
        onSkip={vi.fn()}
        onOpenChange={vi.fn()}
      />
    )
    expect(screen.getByText('授权失败')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'common.retry' }))
    expect(onConnect).toHaveBeenCalledOnce()
    expect(screen.getByText('图纸检索')).toBeVisible()
  })

  it('invokes skip without connecting', async () => {
    const user = userEvent.setup()
    const onSkip = vi.fn()
    render(
      <EngineerConnectionQueueDialog
        queue={{ agentId: 'agent', servers: [{ id: 'one', name: '图纸检索' } as any], index: 0 }}
        onConnect={vi.fn()}
        onSkip={onSkip}
        onOpenChange={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: '跳过此项' }))
    expect(onSkip).toHaveBeenCalledOnce()
  })

  it('cancels the pending authorization when leaving a busy direct dialog', async () => {
    const user = userEvent.setup()
    const onCancelAuthorization = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <EngineerConnectionQueueDialog
        queue={{ agentId: 'agent', servers: [{ id: 'one', name: '图纸检索' } as any], index: 0, direct: true }}
        busy
        onConnect={vi.fn()}
        onSkip={vi.fn()}
        onCancelAuthorization={onCancelAuthorization}
        onOpenChange={onOpenChange}
      />
    )

    await user.click(screen.getByRole('button', { name: '取消' }))

    expect(onCancelAuthorization).toHaveBeenCalledWith(expect.objectContaining({ id: 'one' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does not cancel authorization when the direct dialog is idle', async () => {
    const user = userEvent.setup()
    const onCancelAuthorization = vi.fn()
    render(
      <EngineerConnectionQueueDialog
        queue={{ agentId: 'agent', servers: [{ id: 'one', name: '图纸检索' } as any], index: 0, direct: true }}
        onConnect={vi.fn()}
        onSkip={vi.fn()}
        onCancelAuthorization={onCancelAuthorization}
        onOpenChange={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: '取消' }))

    expect(onCancelAuthorization).not.toHaveBeenCalled()
  })
})
