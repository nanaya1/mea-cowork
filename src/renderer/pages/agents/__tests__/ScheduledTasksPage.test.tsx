import { MockUseDataApiUtils, mockUseQuery } from '@test-mocks/renderer/useDataApi'
import { act, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import type { ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { TabIdContext } from '@renderer/hooks/tab/useCurrentTab'
import { clearConversationLocate, requestConversationLocate } from '@renderer/hooks/useConversationLocateRequest'

import type AgentChat from '../AgentChat'
import ScheduledTasksPage from '../ScheduledTasksPage'

vi.unmock('@cherrystudio/ui')

const state = vi.hoisted(() => ({
  visible: true,
  taskId: 'task' as string | undefined,
  notificationId: undefined as string | undefined,
  runStatus: 'failed' as 'failed' | 'completed'
}))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({ useSearch: () => ({ taskId: state.taskId, notificationId: state.notificationId }) }),
  useNavigate: () => vi.fn()
}))
vi.mock('@renderer/hooks/agent/useTasks', () => ({
  TASKS_PAGE_LIMIT: 50,
  useAllTasks: () => ({ tasks: [] }),
  useTask: () => ({
    task: { id: 'task', runSummary: { status: state.runStatus, finishedAt: '2026-11-11T14:31:00Z' } }
  }),
  useCreateTask: () => ({ createTask: vi.fn() })
}))
vi.mock('@renderer/hooks/agent/useTaskConversation', () => ({
  useTaskConversation: () => ({
    session: state.visible ? { id: 'session' } : null,
    result: { session: { id: 'session' }, logs: [] }
  })
}))
vi.mock('../useAgentConversationBootstrap', () => ({ useAgentConversationBootstrap: (value: unknown) => value }))
vi.mock('../components/ScheduledTaskSidebar', () => ({
  ScheduledTaskGroup: () => null,
  ScheduledTaskActions: () => null
}))
vi.mock('../AgentChat', () => ({
  default: ({
    locateMessageId,
    locateToEnd,
    onLocateMessageHandled,
    conversationToolbar
  }: ComponentProps<typeof AgentChat>) => (
    <>
      <header>{conversationToolbar}</header>
      <button type="button" onClick={onLocateMessageHandled}>
        {locateMessageId ?? (locateToEnd ? 'latest' : 'no request')}
      </button>
    </>
  )
}))
vi.mock('@renderer/components/resourceCatalog/selectors', () => ({
  AgentSelector: () => null
}))
vi.mock('@renderer/components/ScheduledTask/TaskFormDialog', () => ({
  TaskFormDialog: ({ agentSelector }: { agentSelector?: unknown }) => (
    <div data-testid="task-form-agent-selector">{agentSelector ? 'present' : 'missing'}</div>
  )
}))

afterEach(() => {
  clearConversationLocate('task-tab')
  state.visible = true
  state.taskId = 'task'
  state.notificationId = undefined
  state.runStatus = 'failed'
  MockUseDataApiUtils.resetMocks()
})

it('uses the selectable task form when creating a scheduled task', async () => {
  state.taskId = undefined
  MockUseDataApiUtils.mockQueryResult('/agents', { data: { items: [] } as never })

  render(
    <TabIdContext value="task-tab">
      <ScheduledTasksPage />
    </TabIdContext>
  )

  await act(async () => {
    screen.getByRole('button', { name: '添加定时任务' }).click()
  })

  expect(await screen.findByTestId('task-form-agent-selector')).toHaveTextContent('present')
})

it.each(['message', null])('delivers navigation %s only when the task conversation is visible', (messageId) => {
  state.visible = false
  requestConversationLocate('task-tab', 'session', messageId)
  const page = (
    <TabIdContext value="task-tab">
      <ScheduledTasksPage />
    </TabIdContext>
  )
  const view = render(page)
  expect(screen.getByRole('button', { name: 'no request' })).toBeInTheDocument()

  state.visible = true
  view.rerender(
    <TabIdContext value="task-tab">
      <ScheduledTasksPage />
    </TabIdContext>
  )
  const request = screen.getByRole('button', { name: messageId ?? 'latest' })
  act(() => request.click())
  expect(screen.getByRole('button', { name: 'no request' })).toBeInTheDocument()
})

it.each([
  { taskId: 'task', notificationId: 'notice', runStatus: 'failed' as const, visible: true },
  { taskId: 'task', notificationId: 'notice', runStatus: 'failed' as const, visible: false, runId: 'different-run' },
  { taskId: 'another-task', notificationId: 'notice', runStatus: 'failed' as const, visible: false },
  { taskId: 'task', notificationId: 'stale-notice', runStatus: 'failed' as const, visible: false },
  { taskId: 'task', notificationId: 'notice', runStatus: 'completed' as const, visible: false }
])(
  'reveals only matching failure details on focus: %j',
  async ({ taskId, notificationId, runStatus, visible, runId }) => {
    state.notificationId = 'notice'
    state.runStatus = runStatus
    MockUseDataApiUtils.mockQueryResult('/notifications/:id', {
      data: {
        id: notificationId,
        target: { kind: 'scheduled-task', taskId, runId, result: { errorSummary: 'Execution failed' } }
      } as never
    })
    const query = mockUseQuery.getMockImplementation()!
    mockUseQuery.mockImplementation((path, options) => ({
      ...query(path, options),
      ...(path === '/agents' ? { data: undefined } : {})
    }))
    render(
      <TabIdContext value="task-tab">
        <ScheduledTasksPage />
      </TabIdContext>
    )
    expect(screen.queryByText('Execution failed')).not.toBeInTheDocument()
    const label = i18next
      .t(runStatus === 'failed' ? 'agent.tasks.runSummary.failed' : 'agent.tasks.runSummary.completed', { time: '' })
      .trim()
    const summary = screen.getByText((text) => text.startsWith(label)).parentElement!
    expect(Boolean(summary.querySelector('.lucide-info'))).toBe(visible)
    if (visible) {
      act(() => summary.focus())
      expect(await screen.findByRole('tooltip')).toHaveTextContent('Execution failed')
    } else {
      expect(summary).not.toHaveAttribute('tabindex')
    }
  }
)
