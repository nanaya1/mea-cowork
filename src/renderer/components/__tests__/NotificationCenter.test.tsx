import { MockDataApiUtils, mockDataApiService } from '@test-mocks/renderer/DataApiService'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getI18n } from 'react-i18next'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TabsContext, type TabsContextValue } from '@renderer/hooks/tab'
import type { NotificationRecord } from '@shared/data/types/notification'

import { NotificationCenterButton, NotificationCenterPage, NotificationCenterProvider } from '../NotificationCenter'
import { SidebarFooter } from '../Sidebar/SidebarFooter'
import { UserAccountPanel } from '../UserAccountPanel'

vi.unmock('@cherrystudio/ui')
vi.unmock('@data/hooks/useDataApi')

const tabs = { activeTab: { id: 'tab-1', url: '/app/chat' }, updateTab: vi.fn() } as unknown as TabsContextValue

describe('NotificationCenter reading', () => {
  beforeEach(async () => {
    MockDataApiUtils.resetMocks()
    vi.clearAllMocks()
    vi.mocked(window.api.ipcApi.request).mockResolvedValue({ ok: true, data: undefined })
    await getI18n().changeLanguage('en-us')
  })

  it('loads the next cursor on scroll and finds unread notifications outside the first page', async () => {
    let enter: (() => void) | undefined
    const original = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver')
    Object.defineProperty(globalThis, 'IntersectionObserver', {
      configurable: true,
      value: class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          enter = () =>
            this.callback(
              [{ target, isIntersecting: true } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver
            )
        }
        disconnect() {}
      }
    })
    try {
      const read = {
        id: crypto.randomUUID(),
        title: 'Read report',
        readAt: Date.now(),
        createdAt: Date.now(),
        kind: 'system',
        category: 'system',
        message: 'Ready',
        target: null
      }
      const unread = {
        ...read,
        id: crypto.randomUUID(),
        title: 'Older unread report',
        readAt: null,
        createdAt: read.createdAt - 1
      }
      mockDataApiService.get.mockImplementation(async (path, options) => {
        if (path === '/notifications/unread-count') return { count: 1 }
        const query = options?.query
        if (query?.filter === 'unread') return { items: [unread, read] }
        if (query?.cursor === 'older') return { items: [unread] }
        return { items: [read], nextCursor: 'older' }
      })
      const user = userEvent.setup()
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <TabsContext value={tabs}>
            <NotificationCenterProvider>
              <NotificationCenterPage onDismissRequested={vi.fn()} />
            </NotificationCenterProvider>
          </TabsContext>
        </SWRConfig>
      )
      expect(await screen.findByText('Read report')).toBeVisible()
      await user.click(screen.getByRole('button', { name: /Unread 1/ }))
      expect(await screen.findByText('Older unread report')).toBeVisible()
      expect(screen.queryByText('Read report')).not.toBeInTheDocument()
      enter = undefined
      await user.click(screen.getByRole('button', { name: 'All' }))
      await waitFor(() => expect(enter).toBeDefined())
      expect(screen.queryByText('Older unread report')).not.toBeInTheDocument()
      act(() => enter?.())
      expect(await screen.findByText('Older unread report')).toBeVisible()
      expect(screen.getByText('Read report')).toBeVisible()
      expect(screen.getAllByRole('heading', { name: 'Today' })).toHaveLength(1)
    } finally {
      if (original) Object.defineProperty(globalThis, 'IntersectionObserver', original)
      else Reflect.deleteProperty(globalThis, 'IntersectionObserver')
    }
  })

  it('navigates the active tab to notifications without showing a drawer', async () => {
    mockDataApiService.get.mockResolvedValue({ count: 120 })
    const user = userEvent.setup()
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <TabsContext value={tabs}>
          <NotificationCenterProvider>
            <NotificationCenterButton />
          </NotificationCenterProvider>
        </TabsContext>
      </SWRConfig>
    )
    await user.click(await screen.findByRole('button', { name: 'Notifications' }))
    expect(tabs.updateTab).toHaveBeenCalledWith(
      'tab-1',
      expect.objectContaining({ url: '/app/notifications', title: 'Notification center' })
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('120')).not.toBeInTheDocument()
    expect(mockDataApiService.patch).not.toHaveBeenCalled()
  })

  it.each(['full', 'icon'] as const)('keeps unread state on the %s sidebar bell until marked read', async (layout) => {
    let unread = 2
    mockDataApiService.get.mockImplementation(async (path) =>
      path === '/notifications/unread-count' ? { count: unread } : { items: [] }
    )
    mockDataApiService.post.mockImplementation(async () => {
      unread = 0
      return undefined
    })
    const user = userEvent.setup()
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <TabsContext value={tabs}>
          <NotificationCenterProvider>
            <NotificationCenterPage onDismissRequested={vi.fn()} />
            <SidebarFooter layout={layout} user={{ name: 'Alice', action: <NotificationCenterButton /> }} />
            <UserAccountPanel />
          </NotificationCenterProvider>
        </TabsContext>
      </SWRConfig>
    )
    const entry = await screen.findByRole('button', { name: 'Notifications' })
    await waitFor(() => expect(entry).toHaveAccessibleDescription(getI18n().t('notification.center.unread')))
    await user.click(entry)
    expect(await screen.findByRole('heading', { name: 'Notification center' })).toBeVisible()
    expect(entry).toHaveAccessibleDescription(getI18n().t('notification.center.unread'))
    expect(mockDataApiService.patch).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }))
    await waitFor(() => expect(entry).not.toHaveAttribute('aria-describedby'))
  })

  it.each([
    ['assistant', 'prefixed'],
    ['agent', 'prefixed'],
    ['assistant', 'reply-only'],
    ['agent', 'reply-only'],
    ['assistant', 'name-only'],
    ['agent', 'name-only'],
    ['assistant', 'legacy-prefixed'],
    ['agent', 'legacy-prefixed'],
    ['assistant', 'legacy-name-only'],
    ['agent', 'legacy-name-only']
  ] as const)(
    'shows the %s %s success excerpt while keeping failed and scheduled outcomes compact',
    async (source, shape) => {
      const hasReply = shape === 'prefixed' || shape === 'reply-only' || shape === 'legacy-prefixed'
      const message =
        shape === 'reply-only'
          ? 'Brief reply excerpt'
          : hasReply
            ? 'Conversation name to hide\nBrief reply excerpt'
            : 'Conversation name to hide'
      const records: NotificationRecord[] = [
        {
          id: 'c4519cf1-0405-4eb1-a18c-17b263872413',
          eventKey: 'agent-result',
          category: 'system',
          kind: 'task-result',
          title: 'Hidden conversation title',
          message: 'Hidden error details',
          createdAt: Date.now(),
          readAt: null,
          dismissedAt: null,
          target: {
            kind: 'conversation',
            conversationType: 'agent',
            conversationId: 'session',
            result: {
              source: 'agent',
              status: 'failed',
              name: 'Hidden conversation name',
              actor: { name: 'Old agent', emoji: '🍒' },
              durationMs: 12000,
              errorSummary: 'Hidden error details'
            }
          }
        },
        {
          id: 'c4519cf1-0405-4eb1-a18c-17b263872414',
          eventKey: 'assistant-result',
          category: 'system',
          kind: 'queue-completion',
          title: 'Hidden batch count',
          message,
          createdAt: Date.now() - 1000,
          readAt: null,
          dismissedAt: null,
          target: {
            kind: 'conversation',
            conversationType: source,
            conversationId: 'topic',
            ...(shape.startsWith('legacy-') ? {} : { replyPreview: hasReply ? 'Brief reply excerpt' : '' })
          }
        },
        {
          id: 'c4519cf1-0405-4eb1-a18c-17b263872415',
          eventKey: 'scheduled-result',
          category: 'system',
          kind: 'task-result',
          title: 'Hidden result title',
          message: 'Hidden task detail',
          createdAt: Date.now() - 2000,
          readAt: null,
          dismissedAt: null,
          target: {
            kind: 'scheduled-task',
            taskId: 'deleted-task',
            result: { source: 'scheduled-task', status: 'interrupted', name: 'Saved scheduled task' }
          }
        }
      ]
      mockDataApiService.get.mockImplementation(async (path) => {
        if (path === '/notifications') return { items: records }
        if (path === '/notifications/unread-count') return { count: 3 }
        if (path === '/agent-sessions/session') return { name: 'Renamed task' }
        if (path === '/agent-sessions/topic') return { name: 'Queued task' }
        if (path === '/topics/topic') return { name: 'Queued conversation' }
        throw new Error('Deleted source')
      })
      const user = userEvent.setup()
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <TabsContext value={tabs}>
            <NotificationCenterProvider>
              <NotificationCenterPage onDismissRequested={vi.fn()} />
              <NotificationCenterButton />
            </NotificationCenterProvider>
          </TabsContext>
        </SWRConfig>
      )
      await user.click(await screen.findByRole('button', { name: /Notifications/ }))
      expect(await screen.findByText('Renamed task')).toBeVisible()
      expect(await screen.findByText(source === 'agent' ? 'Queued task' : 'Queued conversation')).toBeVisible()
      expect(await screen.findByText('Saved scheduled task')).toBeVisible()
      expect(screen.getByRole('list', { name: 'Notification center' })).not.toHaveTextContent(/[🍒🤖]/u)
      for (const label of ['Failed', hasReply ? 'Brief reply excerpt' : 'Completed', 'Interrupted'])
        expect(screen.getByText(label)).toBeVisible()
      expect(screen.queryByText('Old agent')).not.toBeInTheDocument()
      expect(screen.queryByText(/Conversation name to hide/)).not.toBeInTheDocument()
      for (const record of records) {
        const list = screen.getByRole('list', { name: 'Notification center' })
        expect(within(list).queryByText(record.title)).not.toBeInTheDocument()
        if (record.kind !== 'queue-completion') expect(within(list).queryByText(record.message)).not.toBeInTheDocument()
      }
      expect(mockDataApiService.patch).not.toHaveBeenCalled()
    }
  )

  it('groups runs by local calendar day and keeps their result separate from the current schedule', async () => {
    const today = new Date()
    today.setHours(12, 0, 0, 0)
    const yesterday = new Date(today)
    yesterday.setDate(today.getDate() - 1)
    const records: NotificationRecord[] = [today.getTime(), today.getTime() - 60000, yesterday.getTime()].map(
      (createdAt, index) => ({
        id: crypto.randomUUID(),
        eventKey: 'run-' + index,
        category: 'system',
        kind: 'task-result',
        title: 'Old name',
        message: 'Old plan',
        createdAt,
        readAt: null,
        dismissedAt: null,
        target: {
          kind: 'scheduled-task',
          taskId: 'daily',
          result: { source: 'scheduled-task', status: index === 0 ? 'failed' : 'succeeded', name: 'Old name' }
        }
      })
    )
    mockDataApiService.get.mockImplementation(async (path) =>
      path === '/notifications'
        ? { items: records }
        : { name: 'Daily report', trigger: { kind: 'cron', expr: '45 20 * * *' } }
    )
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <NotificationCenterPage onDismissRequested={vi.fn()} />
      </SWRConfig>
    )
    const list = await screen.findByRole('list')
    expect(await within(list).findByRole('heading', { name: 'Today' })).toBeVisible()
    expect(within(list).getByRole('heading', { name: 'Yesterday' })).toBeVisible()
    await waitFor(() => expect(within(list).getAllByText('Daily at 20:45')).toHaveLength(3))
    expect(within(list).getAllByText('Daily report')).toHaveLength(3)
    expect(within(list).getByText('Failed')).toBeVisible()
    expect(within(list).getAllByText('Completed')).toHaveLength(2)
    expect(list).not.toHaveTextContent('Old plan')
  })

  it.each([null, 1])('only persists unread announcements (readAt=%s)', async (readAt) => {
    const content =
      '**中文** 😀\n<b>Full announcement details</b>\n[link](https://example.com)\n' + '完整公告内容。'.repeat(30)
    const record: NotificationRecord = {
      id: 'c4519cf1-0405-4eb1-a18c-17b263872413',
      eventKey: 'announcement:reading',
      category: 'official',
      kind: 'announcement',
      title: 'Product announcement',
      message: 'Announcement preview',
      createdAt: 1,
      readAt,
      dismissedAt: null,
      target: { kind: 'announcement', content, url: 'https://example.com/news' }
    }
    mockDataApiService.get.mockImplementation(async (path) =>
      path === '/notifications' ? { items: [{ ...record }] } : { count: record.readAt === null ? 1 : 0 }
    )
    mockDataApiService.patch.mockImplementation(async () => {
      record.readAt = 2
    })
    const user = userEvent.setup()
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <TabsContext value={tabs}>
          <NotificationCenterProvider>
            <NotificationCenterPage onDismissRequested={vi.fn()} />
            <NotificationCenterButton />
          </NotificationCenterProvider>
        </TabsContext>
      </SWRConfig>
    )
    await user.click(await screen.findByRole('button', { name: 'Notifications' }))
    const item = await screen.findByRole('button', { name: record.title })
    const bell = screen.getByRole('button', { name: 'Notifications' })
    expect(item).toHaveAccessibleDescription(readAt === null ? 'Unread' : '')
    expect(bell).toHaveAccessibleDescription(readAt === null ? 'Unread' : '')
    expect(item).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(record.message)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument()
    const previewText = content
    const preview = within(item).getByText(previewText, { normalizer: (text) => text })
    // The collapsed preview fades; expansion must remove this mask in place.
    expect(preview).toHaveClass('[mask-image:linear-gradient(to_bottom,black_75%,transparent)]')
    await user.click(item)
    const body = await within(item).findByText(content, { normalizer: (text) => text })
    expect(body).toBeVisible()
    expect(item).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => {
      expect(item).toHaveAccessibleDescription('')
      expect(bell).toHaveAccessibleDescription('')
    })
    expect(screen.getAllByText(content, { normalizer: (text) => text })).toHaveLength(1)
    expect(body).not.toHaveClass('[mask-image:linear-gradient(to_bottom,black_75%,transparent)]')
    expect(body.textContent).toBe(content)
    expect(screen.queryByRole('link', { name: 'link' })).not.toBeInTheDocument()
    // Preserving line breaks is part of the announcement text contract.
    expect(body).toHaveClass('whitespace-pre-wrap')
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(window.api.ipcApi.request).toHaveBeenCalledWith('system.shell.open_website', 'https://example.com/news')
    await user.click(item)
    await waitFor(() => expect(item).toHaveAttribute('aria-expanded', 'false'))
    expect(item).toHaveAttribute('aria-expanded', 'false')
    expect(within(item).getByText(previewText, { normalizer: (text) => text })).toBeVisible()
    await user.click(item)
    expect(await screen.findByText(content, { normalizer: (text) => text })).toBeVisible()
    expect(record.readAt).not.toBeNull()
    expect(mockDataApiService.patch).toHaveBeenCalledTimes(readAt === null ? 1 : 0)
    if (readAt === null) {
      expect(mockDataApiService.patch).toHaveBeenCalledWith(`/notifications/${record.id}`, {
        body: { read: true },
        query: undefined
      })
    }
  })
})
