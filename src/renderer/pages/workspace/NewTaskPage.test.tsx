// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { QuickPanelProvider } from '@renderer/components/QuickPanel'
import type * as UseCacheModule from '@renderer/data/hooks/useCache'

type SkillFixture = {
  id: string
  name: string
  description: string
  folderName: string
  isGlobalEnabled: boolean
  isEnabled: boolean
}

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  reuseOrCreateTopic: vi.fn(),
  reuseOrCreateSession: vi.fn(),
  streamOpen: vi.fn(),
  seedChatMessages: vi.fn(),
  seedAgentMessages: vi.fn(),
  invalidateCache: vi.fn(),
  closeConversationTabs: vi.fn(),
  toastError: vi.fn(),
  updateModel: vi.fn(),
  setChatModel: vi.fn(),
  updateSession: vi.fn(),
  handOffAgentDraft: vi.fn(),
  preferenceValues: {} as Record<string, unknown>,
  agentModel: null as string | null,
  assistants: [{ id: 'assistant-1' }, { id: 'assistant-2' }] as {
    id: string
    builtinRole?: 'assistant' | null
    modelId?: string | null
  }[],
  agents: [
    { id: 'agent-1', name: 'Custom agent', configuration: {} },
    { id: 'craftsman-agent', name: 'User-renamed builtin', configuration: { builtin_role: 'assistant' } }
  ] as { id: string; name: string; configuration: Record<string, unknown> }[],
  lastUsedAssistantId: 'assistant-2' as string | null,
  setLastUsedAssistantId: vi.fn(),
  routeSearch: {} as { mode?: 'chat' | 'agent'; skillId?: string; mcpServerId?: string },
  servers: [] as { id: string; name: string; isActive: boolean }[],
  bindings: [] as string[],
  globalSkills: [] as SkillFixture[],
  launchSkillDetail: undefined as SkillFixture | undefined,
  refetchLaunchSkill: vi.fn(),
  agentSkillsByAgent: {} as Record<string, SkillFixture[]>,
  updateAgent: vi.fn(),
  preflight: vi.fn(async () => ({
    canRun: true,
    blockedBy: [] as Array<{ kind: string; id: string; reason: string; message?: string }>
  })),
  renderQuickPanelHarness: false,
  chatProps: undefined as Record<string, unknown> | undefined,
  agentProps: undefined as Record<string, unknown> | undefined
}))

vi.mock('@renderer/components/VirtualList', async () => {
  const React = await import('react')
  return {
    DynamicVirtualList: ({
      children,
      list,
      ref
    }: {
      children: (item: { id?: string }, index: number) => ReactNode
      list: Array<{ id?: string }>
      ref?: React.Ref<{ scrollToIndex: () => void; scrollToOffset: () => void }>
    }) => {
      React.useImperativeHandle(ref, () => ({ scrollToIndex: vi.fn(), scrollToOffset: vi.fn() }))
      return React.createElement(
        'div',
        null,
        list.map((item, index) => React.createElement(React.Fragment, { key: item.id ?? index }, children(item, index)))
      )
    }
  }
})

vi.mock('@cherrystudio/ui', async () => {
  const React = await import('react')
  return {
    Alert: ({ action, message }: { action?: ReactNode; message?: ReactNode }) =>
      React.createElement('div', { role: 'alert' }, message, action),
    Badge: ({ children }: { children: ReactNode }) => React.createElement('span', null, children),
    Dialog: ({ children }: { children: ReactNode }) => React.createElement('div', null, children),
    DialogContent: ({ children }: { children: ReactNode }) => React.createElement('div', null, children),
    DialogFooter: ({ children }: { children: ReactNode }) => React.createElement('div', null, children),
    DialogHeader: ({ children }: { children: ReactNode }) => React.createElement('div', null, children),
    DialogTitle: ({ children }: { children: ReactNode }) => React.createElement('h2', null, children),
    ConfirmDialog: ({
      open,
      title,
      description,
      confirmText,
      cancelText,
      onConfirm,
      onOpenChange
    }: {
      open?: boolean
      title?: ReactNode
      description?: ReactNode
      confirmText?: string
      cancelText?: string
      onConfirm?: () => void
      onOpenChange?: (open: boolean) => void
    }) =>
      open
        ? React.createElement(
            'div',
            { role: 'dialog' },
            React.createElement('h2', null, title),
            React.createElement('div', null, description),
            React.createElement('button', { onClick: () => onOpenChange?.(false) }, cancelText ?? 'Cancel'),
            React.createElement(
              'button',
              {
                onClick: () => {
                  onConfirm?.()
                  onOpenChange?.(false)
                }
              },
              confirmText ?? 'Confirm'
            )
          )
        : null,
    Button: ({
      children,
      loading,
      size,
      variant,
      ...props
    }: ComponentProps<'button'> & { loading?: boolean; size?: string; variant?: string }) => {
      void loading
      void size
      void variant
      return React.createElement('button', props, children)
    },
    CustomTag: ({ children }: { children: ReactNode }) => React.createElement('span', null, children),
    Tabs: ({ children, onValueChange }: { children: ReactNode; onValueChange?: () => void }) => {
      void onValueChange
      return React.createElement('div', null, children)
    },
    TabsContent: ({ children }: { children: ReactNode }) => React.createElement('div', null, children),
    TabsList: ({ children }: { children: ReactNode }) => React.createElement('div', null, children),
    TabsTrigger: ({ children }: { children: ReactNode }) => React.createElement('button', null, children),
    Kbd: ({ children }: { children: ReactNode }) => React.createElement('kbd', null, children)
  }
})

vi.mock('@logger', () => ({
  loggerService: {
    withContext: () => ({ error: vi.fn() })
  }
}))

vi.mock('@renderer/assets/images/logo.png', () => ({ default: 'logo.png' }))

vi.mock('@renderer/components/composer/variants/ChatComposer', async () => {
  const React = await import('react')
  const { QuickPanelView, useQuickPanel } = await import('@renderer/components/QuickPanel')
  const chatInputAdapter = {
    deleteTriggerRange: vi.fn(),
    focus: vi.fn(),
    getCursorOffset: () => 1,
    getText: () => '/',
    insertText: vi.fn(),
    subscribeInput: vi.fn()
  }

  return {
    ChatPlacementComposer: (props: Record<string, unknown>) => {
      mocks.chatProps = props
      if (!mocks.renderQuickPanelHarness) return React.createElement('div', { 'aria-label': 'chat-composer' })

      const ChatQuickPanelHarness = () => {
        const quickPanel = useQuickPanel()
        return React.createElement(
          React.Fragment,
          null,
          React.createElement('output', { 'aria-label': 'quick-panel-visible' }, String(quickPanel.isVisible)),
          React.createElement(
            'output',
            { 'aria-label': 'chat-quick-panel-fill' },
            String(quickPanel.fillToAvailableHeight)
          ),
          React.createElement(
            'button',
            {
              onClick: () =>
                quickPanel.open({
                  list: Array.from({ length: 10 }, (_, index) => ({
                    id: `chat-action-${index}`,
                    label: index === 0 ? 'Chat action' : `Chat action ${index + 1}`,
                    icon: undefined
                  })),
                  symbol: '/',
                  queryAnchor: 0,
                  trackInputQuery: true,
                  triggerInfo: { type: 'input', position: 0, originalText: '/' }
                })
            },
            'Type slash'
          ),
          React.createElement(QuickPanelView, { inputAdapter: chatInputAdapter })
        )
      }

      return React.createElement(ChatQuickPanelHarness)
    }
  }
})

vi.mock('@renderer/components/composer/variants/AgentComposer', async () => {
  const React = await import('react')
  const { QuickPanelView, useQuickPanel } = await import('@renderer/components/QuickPanel')
  const agentInputAdapter = {
    deleteTriggerRange: vi.fn(),
    focus: vi.fn(),
    getCursorOffset: () => 0,
    getText: () => '',
    insertText: vi.fn(),
    subscribeInput: vi.fn()
  }

  return {
    AgentHomeComposer: (props: Record<string, unknown>) => {
      mocks.agentProps = props
      const quickPanel = useQuickPanel()
      React.useEffect(() => {
        if (quickPanel.isVisible && quickPanel.triggerInfo?.type === 'input') {
          quickPanel.close('input_trigger_removed')
        }
      }, [quickPanel])

      return React.createElement(
        'div',
        { 'aria-label': 'agent-composer' },
        React.createElement(
          'button',
          { onClick: () => (props.onAgentChange as (id: string) => void)('agent-1') },
          'Select agent'
        ),
        mocks.renderQuickPanelHarness
          ? React.createElement(
              React.Fragment,
              null,
              React.createElement(
                'output',
                { 'aria-label': 'agent-quick-panel-fill' },
                String(quickPanel.fillToAvailableHeight)
              ),
              React.createElement(QuickPanelView, { inputAdapter: agentInputAdapter })
            )
          : null
      )
    }
  }
})

// 原整体替换 mock 保留备查：EngineerRecruitDialogs 开始使用 useSharedCacheValue 后，
// 整体替换会漏掉新导出导致整页 50 例级联失败；改为 importOriginal 只覆盖 usePersistCache。
// vi.mock('@renderer/data/hooks/useCache', () => ({
//   usePersistCache: () => [mocks.lastUsedAssistantId, mocks.setLastUsedAssistantId]
// }))
vi.mock('@renderer/data/hooks/useCache', async (importOriginal) => {
  const actual = await importOriginal<typeof UseCacheModule>()
  return {
    ...actual,
    usePersistCache: () => [mocks.lastUsedAssistantId, mocks.setLastUsedAssistantId],
    // 测试环境无 cacheService 共享快照，视为「无缓存的工具列表」
    useSharedCacheValue: () => undefined
  }
})

vi.mock('@renderer/data/hooks/usePreference', () => ({
  usePreference: (key: string) => [mocks.preferenceValues[key] ?? null, vi.fn()]
}))

vi.mock('@renderer/data/hooks/useDataApi', () => ({
  useInvalidateCache: () => mocks.invalidateCache,
  useMutation: () => ({ trigger: vi.fn() }),
  useQuery: (path: string, options?: { params?: { skillId: string } }) => {
    if (path === '/skills/:skillId') {
      return {
        data: mocks.launchSkillDetail ?? mocks.globalSkills.find((skill) => skill.id === options?.params?.skillId),
        isLoading: false,
        isRefreshing: false,
        error: undefined,
        refetch: mocks.refetchLaunchSkill
      }
    }
    return {
      data: path === '/agents' ? { items: mocks.agents } : path === '/skills' ? mocks.globalSkills : [],
      isLoading: false,
      isRefreshing: false,
      error: undefined
    }
  }
}))

vi.mock('@renderer/hooks/useMcpServer', () => ({
  useMcpServers: () => ({ mcpServers: mocks.servers, refetch: vi.fn(async () => ({ items: mocks.servers })) })
}))

vi.mock('@renderer/hooks/agent/useAgent', () => ({
  useAgent: (id: string | null) => ({
    agent: id
      ? { ...mocks.agents.find((agent) => agent.id === id), id, mcps: mocks.bindings, model: mocks.agentModel }
      : undefined,
    isLoading: false
  }),
  useUpdateAgent: () => ({ updateModel: mocks.updateModel })
}))

vi.mock('@renderer/hooks/agent/useSession', () => ({
  useUpdateSession: () => ({ updateSession: mocks.updateSession })
}))

vi.mock('@renderer/hooks/resourceCatalog', () => ({
  useAgentMutationsById: () => ({ updateAgent: mocks.updateAgent })
}))

vi.mock('@renderer/hooks/resourceViewSources', () => ({
  useAssistantTopicsSource: () => ({ reuseOrCreateTopic: mocks.reuseOrCreateTopic }),
  useAgentSessionsSource: () => ({ reuseOrCreateSession: mocks.reuseOrCreateSession })
}))

vi.mock('@renderer/hooks/tab', () => ({
  useCurrentTabId: () => 'tab-1',
  useCloseConversationTabs: () => mocks.closeConversationTabs
}))

vi.mock('@renderer/hooks/useAgentSessionParts', () => ({
  useAgentSessionParts: () => ({ seedReservedMessages: mocks.seedAgentMessages })
}))

vi.mock('@renderer/hooks/useAssistant', () => ({
  useAssistant: (id: string | null) => {
    const assistant = mocks.assistants.find((candidate) => candidate.id === id)
    return {
      assistant,
      model: assistant?.modelId ? { id: assistant.modelId } : undefined,
      setModel: mocks.setChatModel
    }
  },
  useAssistants: () => ({
    assistants: mocks.assistants,
    hasLoaded: true,
    isLoading: false,
    isRefreshing: false
  })
}))

vi.mock('@renderer/hooks/useModel', () => ({
  useModelById: (id?: string) => ({ model: { id: id ?? 'model', isEnabled: true }, isLoading: false })
}))

vi.mock('@renderer/hooks/useProvider', () => ({
  useProviders: () => ({ providers: [] })
}))

vi.mock('@renderer/hooks/useSkills', () => ({
  useInstalledSkills: (agentId?: string) => ({
    skills: agentId ? (mocks.agentSkillsByAgent[agentId] ?? []) : [],
    loading: false,
    refreshing: false,
    error: null
  })
}))

vi.mock('@renderer/hooks/useOfficialEngineers', () => ({
  useOfficialEngineers: () => ({
    items: [],
    profiles: [],
    loading: false,
    error: null,
    refresh: vi.fn(),
    detail: vi.fn(),
    recruit: vi.fn(),
    update: vi.fn(),
    toggle: vi.fn(),
    remove: vi.fn(),
    preflight: mocks.preflight
  })
}))

vi.mock('@renderer/hooks/useTopicMessages', () => ({
  useTopicMessages: () => ({ mutate: vi.fn() })
}))

vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    request: (...args: unknown[]) => mocks.streamOpen(...args)
  }
}))

vi.mock('@renderer/services/agentDraftHandoff', () => ({
  handOffAgentDraft: (...args: unknown[]) => mocks.handOffAgentDraft(...args)
}))

vi.mock('@renderer/hooks/useTopicMessagesCache', () => ({
  useTopicMessagesCache: () => ({ seedReservedMessages: mocks.seedChatMessages })
}))

vi.mock('@renderer/services/aiTransport', () => ({
  getStreamBlockedMessage: () => 'Blocked'
}))

vi.mock('@renderer/services/toast', () => ({
  toast: { error: mocks.toastError }
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
  useSearch: () => mocks.routeSearch
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'workspace.newTask.skillCreatorPrompt' ? '请帮我创建一个可以实现「……」的 skill' : key),
    i18n: { language: 'zh-CN', resolvedLanguage: 'zh-CN' }
  })
}))

import NewTaskPage from './NewTaskPage'

type ChatOnSend = (text: string, options?: Record<string, unknown>) => Promise<boolean>
type AgentOnSend = (message?: { text: string }, options?: Record<string, unknown>) => Promise<boolean>

const getChatOnSend = () => mocks.chatProps?.onSend as ChatOnSend
const getChatOnAssistantChange = () => mocks.chatProps?.onDraftAssistantChange as (id: string | null) => void
const getAgentOnSend = () => mocks.agentProps?.sendMessage as AgentOnSend
const getAgentOnChange = () => mocks.agentProps?.onAgentChange as (id: string | null) => void
const getAgentOnWorkspaceChange = () => mocks.agentProps?.onWorkspaceChange as (id: string | null) => void
const chatDraftCleared = () => (mocks.chatProps?.onDraftCleared as (() => void) | undefined)?.()
const agentDraftCleared = () => (mocks.agentProps?.onDraftCleared as (() => void) | undefined)?.()

async function selectAgent() {
  await userEvent.click(screen.getByRole('button', { name: 'Select agent' }))
  expect(mocks.agentProps?.agentId).toBe('agent-1')
}

beforeEach(() => {
  mocks.assistants = [{ id: 'assistant-1' }, { id: 'assistant-2' }]
  mocks.agents = [
    { id: 'agent-1', name: 'Custom agent', configuration: {} },
    { id: 'craftsman-agent', name: 'User-renamed builtin', configuration: { builtin_role: 'assistant' } }
  ]
  mocks.lastUsedAssistantId = 'assistant-2'
  mocks.renderQuickPanelHarness = false
  mocks.routeSearch = {}
  mocks.servers = []
  mocks.bindings = []
  mocks.globalSkills = []
  mocks.launchSkillDetail = undefined
  mocks.refetchLaunchSkill.mockReset().mockResolvedValue(undefined)
  mocks.agentSkillsByAgent = {}
  mocks.updateAgent.mockResolvedValue({})
  mocks.preferenceValues = { 'chat.default_model_id': 'provider:model' }
  mocks.agentModel = null
  mocks.updateModel.mockResolvedValue({ id: 'craftsman-agent' })
  mocks.updateSession.mockReset().mockResolvedValue({ id: 'session-1', model: 'provider::selected' })
  mocks.reuseOrCreateTopic.mockResolvedValue({ topic: { id: 'topic-1' } })
  mocks.reuseOrCreateSession.mockResolvedValue({
    session: { id: 'session-1' },
    deletedDuplicateSessionIds: []
  })
  mocks.streamOpen.mockResolvedValue({ mode: 'started', reservedMessages: [] })
  mocks.seedChatMessages.mockResolvedValue(undefined)
  mocks.seedAgentMessages.mockResolvedValue(undefined)
  mocks.invalidateCache.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.chatProps = undefined
  mocks.agentProps = undefined
})

describe('NewTaskPage', () => {
  it('keeps the MEA new-task composer layout switches enabled', () => {
    render(<NewTaskPage />)

    expect(mocks.chatProps?.showAssistantControl).toBe(false)
    expect(mocks.chatProps?.modelControlInSendAccessory).toBe(true)
    expect(mocks.chatProps?.hideBelowControls).toBe(true)
    expect(mocks.agentProps?.showAgentControl).toBe(false)
    expect(mocks.agentProps?.modelControlInSendAccessory).toBe(true)
    expect(mocks.agentProps?.toolShortcutsBeforeContextControls).toBe(true)
  })

  it('shows engineer guide questions and prepends the selected question to the draft', async () => {
    mocks.agents = [
      {
        id: 'agent-1',
        name: 'Quality engineer',
        configuration: { engineer: { source: 'local', enabled: true, guideQuestions: ['检查这张图纸的关键尺寸'] } }
      },
      { id: 'craftsman-agent', name: 'User-renamed builtin', configuration: { builtin_role: 'assistant' } }
    ]

    render(<NewTaskPage />)
    await selectAgent()

    const guideQuestion = '检查这张图纸的关键尺寸'
    expect(mocks.agentProps?.leadingControl).not.toBeNull()
    expect(
      (mocks.agentProps?.additionalToolLaunchers as Array<{ id: string }> | undefined)?.map((item) => item.id)
    ).toEqual(['engineers'])
    expect(screen.getByRole('button', { name: guideQuestion })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: guideQuestion }))
    expect(mocks.handOffAgentDraft).toHaveBeenCalledExactlyOnceWith('new-task:tab-1:agent:pending', {
      text: guideQuestion,
      tokens: [],
      files: [],
      knowledgeBaseIds: [],
      prepend: true
    })
  })

  it('keeps the chat slash panel open while the inactive agent composer is mounted', async () => {
    mocks.renderQuickPanelHarness = true
    const user = userEvent.setup()

    render(
      <QuickPanelProvider>
        <NewTaskPage />
      </QuickPanelProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Type slash' }))

    await waitFor(() => expect(screen.getByLabelText('quick-panel-visible')).toHaveTextContent('true'))
    expect(screen.getByText('Chat action')).toBeVisible()
  })

  it('caps both new-task quick panels to the height available above their composers', async () => {
    mocks.renderQuickPanelHarness = true
    const user = userEvent.setup()
    const getRectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function rectFor(this: HTMLElement) {
        const top = this.dataset.composerDockLayer !== undefined ? 100 : 0
        const bottom = this.dataset.testid === 'quick-panel' ? 400 : top
        return {
          x: 0,
          y: top,
          top,
          right: 0,
          bottom,
          left: 0,
          width: 0,
          height: bottom - top,
          toJSON: () => ({})
        }
      })

    try {
      render(<NewTaskPage />)
      await user.click(screen.getByRole('button', { name: 'Type slash' }))

      await waitFor(() => {
        expect(screen.getByLabelText('chat-quick-panel-fill')).toHaveTextContent('true')
        expect(screen.getByLabelText('agent-quick-panel-fill')).toHaveTextContent('true')
        expect(screen.getAllByTestId('quick-panel')[0]).toHaveStyle({ maxHeight: '292px' })
      })
      expect(screen.getAllByTestId('quick-panel')).toHaveLength(2)
      expect(screen.getAllByTestId('quick-panel').every((panel) => panel.closest('[data-composer-dock-layer]'))).toBe(
        true
      )
    } finally {
      getRectSpy.mockRestore()
    }
  })

  it('uses the shared default assistant priority for new chat tasks', () => {
    render(<NewTaskPage />)

    expect(mocks.chatProps?.assistantId).toBe('assistant-2')
  })

  it('uses the default chat model once it becomes available for the unconfigured built-in assistant', async () => {
    mocks.routeSearch = { mode: 'chat' }
    const assistant = { id: 'assistant-2', builtinRole: 'assistant' as const, modelId: null as string | null }
    mocks.assistants = [assistant]
    mocks.preferenceValues = {}
    mocks.setChatModel.mockImplementation(async (model: { id: string }) => {
      assistant.modelId = model.id
    })
    const { rerender } = render(<NewTaskPage />)
    expect(assistant.modelId).toBeNull()

    mocks.preferenceValues = { 'chat.default_model_id': 'xuelang::default-model' }
    rerender(<NewTaskPage />)

    await waitFor(() => expect(assistant.modelId).toBe('xuelang::default-model'))
    rerender(<NewTaskPage />)
    expect(mocks.chatProps?.resolvedContext).toMatchObject({ model: { id: 'xuelang::default-model' } })
  })

  it.each([
    { builtinRole: null, modelId: null, defaultModelId: 'xuelang::default-model' },
    { builtinRole: 'assistant' as const, modelId: 'xuelang::existing', defaultModelId: 'xuelang::default-model' },
    { builtinRole: 'assistant' as const, modelId: null, defaultModelId: 'cherryai::qwen' },
    { builtinRole: 'assistant' as const, modelId: null, defaultModelId: 'cherryin::legacy' },
    { builtinRole: 'assistant' as const, modelId: null, defaultModelId: 'cherryai-subscription::legacy' }
  ])('preserves the chat model binding for %j', ({ builtinRole, modelId, defaultModelId }) => {
    mocks.routeSearch = { mode: 'chat' }
    const assistant = { id: 'assistant-2', builtinRole, modelId }
    mocks.assistants = [assistant]
    mocks.preferenceValues = { 'chat.default_model_id': defaultModelId }
    mocks.setChatModel.mockImplementation(async (model: { id: string }) => {
      assistant.modelId = model.id
    })

    render(<NewTaskPage />)

    expect(assistant.modelId).toBe(modelId)
  })

  it('selects the builtin craftsman agent by role for new agent tasks', async () => {
    render(<NewTaskPage />)

    await waitFor(() => expect(mocks.agentProps?.agentId).toBe('craftsman-agent'))
    expect(mocks.agentProps?.sendDisabled).toBe(false)
  })

  it('provisions the default model onto the builtin craftsman agent without one', async () => {
    render(<NewTaskPage />)

    await waitFor(() =>
      expect(mocks.updateModel).toHaveBeenCalledWith(
        { agentId: 'craftsman-agent', modelId: 'provider:model' },
        { showSuccessToast: false }
      )
    )
  })

  it('does not provision a model when the default model is unset or the managed CherryAI default', () => {
    mocks.preferenceValues = { 'chat.default_model_id': null }
    render(<NewTaskPage />)
    expect(mocks.updateModel).not.toHaveBeenCalled()

    cleanup()
    mocks.preferenceValues = { 'chat.default_model_id': 'cherryai::qwen' }
    render(<NewTaskPage />)
    expect(mocks.updateModel).not.toHaveBeenCalled()
  })

  it('does not provision a model when the craftsman agent already has one or a custom agent is selected', async () => {
    mocks.agentModel = 'provider:custom'
    render(<NewTaskPage />)
    await waitFor(() => expect(mocks.agentProps?.agentId).toBe('craftsman-agent'))
    expect(mocks.updateModel).not.toHaveBeenCalled()

    cleanup()
    mocks.agentModel = null
    mocks.agents = [{ id: 'agent-1', name: 'Custom agent', configuration: {} }]
    render(<NewTaskPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Select agent' }))
    await waitFor(() => expect(mocks.agentProps?.agentId).toBe('agent-1'))
    expect(mocks.updateModel).not.toHaveBeenCalled()
  })

  it('keeps the same agent composer visible before and after selecting an agent', async () => {
    render(<NewTaskPage />)

    const composer = screen.getByLabelText('agent-composer')
    expect(mocks.chatProps?.scopeKey).toBe('new-task:tab-1:chat')
    // v2.1.4 uses the temporary session id as the agent draft boundary.
    expect(mocks.agentProps?.sessionId).toBe('new-task:tab-1:agent:pending')
    await waitFor(() => expect(mocks.agentProps?.agentId).toBe('craftsman-agent'))

    await selectAgent()

    expect(screen.getByLabelText('agent-composer')).toBe(composer)
    expect(mocks.agentProps?.sessionId).toBe('new-task:tab-1:agent:pending')
    expect(mocks.agentProps?.sendDisabled).toBe(false)
    expect(screen.getByLabelText('chat-composer')).toBeInTheDocument()
  })

  it('opens with the selected active connector without changing existing bindings', async () => {
    mocks.routeSearch = { mode: 'agent', mcpServerId: 'weather' }
    mocks.servers = [{ id: 'weather', name: 'Weather', isActive: true }]
    mocks.bindings = ['weather']
    render(<NewTaskPage />)
    await waitFor(() => expect(mocks.agentProps?.sendDisabled).toBe(false))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await getAgentOnSend()(undefined, { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } })
    expect(mocks.updateAgent).not.toHaveBeenCalled()
  })

  it('starts the builtin assistant with no bindings checked and saves the draft selection only on the task', async () => {
    mocks.bindings = ['weather', 'other']
    render(<NewTaskPage />)
    await waitFor(() => expect(mocks.agentProps?.sendDisabled).toBe(false))
    const draft = mocks.agentProps?.sessionOverride as {
      selectedMcpIds: string[]
      onDraftMcpChange: (ids: string[]) => void
    }
    expect(draft.selectedMcpIds).toEqual([])
    act(() => draft.onDraftMcpChange(['weather']))
    expect(mocks.updateSession).not.toHaveBeenCalled()
    await getAgentOnSend()(undefined, { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } })
    expect(mocks.updateSession).toHaveBeenCalledWith(
      { id: 'session-1', selectedMcpIds: ['weather'] },
      { showSuccessToast: false }
    )
    expect(mocks.updateAgent).not.toHaveBeenCalled()
  })

  it('sends a builtin task without MCP when the user checks nothing', async () => {
    mocks.bindings = ['weather', 'other']
    render(<NewTaskPage />)
    await waitFor(() => expect(mocks.agentProps?.sendDisabled).toBe(false))
    await getAgentOnSend()(undefined, { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } })
    expect(mocks.reuseOrCreateSession).toHaveBeenCalledWith('craftsman-agent', expect.anything())
    expect(mocks.updateSession).not.toHaveBeenCalled()
    expect(mocks.updateAgent).not.toHaveBeenCalled()
  })

  it('keeps the builtin assistant unchecked when switching agents and back', async () => {
    mocks.bindings = ['weather']
    render(<NewTaskPage />)
    await waitFor(() => expect(mocks.agentProps?.sendDisabled).toBe(false))
    const draft = () =>
      mocks.agentProps?.sessionOverride as {
        selectedMcpIds: string[]
        onDraftMcpChange: (ids: string[]) => void
      }
    act(() => draft().onDraftMcpChange(['weather']))
    expect(draft().selectedMcpIds).toEqual(['weather'])
    act(() => getAgentOnChange()('agent-1'))
    expect(draft().selectedMcpIds).toEqual([])
    act(() => getAgentOnChange()('craftsman-agent'))
    expect(draft().selectedMcpIds).toEqual([])
  })

  it('still starts an engineer with all of its bindings checked', async () => {
    mocks.agents = [
      {
        id: 'agent-1',
        name: '本地工程师',
        configuration: { engineer: { source: 'local', enabled: true } }
      }
    ]
    mocks.bindings = ['weather', 'other']
    render(<NewTaskPage />)
    await selectAgent()
    await waitFor(() => expect(mocks.agentProps?.sendDisabled).toBe(false))
    const draft = mocks.agentProps?.sessionOverride as { selectedMcpIds: string[] }
    expect(draft.selectedMcpIds).toEqual(['weather', 'other'])
  })

  it('adds only the launched connector to a builtin task on send and keeps the other bindings on the agent', async () => {
    mocks.routeSearch = { mode: 'agent', mcpServerId: 'weather' }
    mocks.servers = [{ id: 'weather', name: 'Weather', isActive: true }]
    mocks.bindings = ['other']
    render(<NewTaskPage />)
    await waitFor(() => expect(mocks.agentProps?.sendDisabled).toBe(false))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mocks.updateAgent).not.toHaveBeenCalled()
    await getAgentOnSend()(undefined, { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } })
    expect(mocks.updateAgent).toHaveBeenCalledWith({ mcps: ['other', 'weather'] })
    expect(mocks.updateSession).toHaveBeenCalledWith(
      { id: 'session-1', selectedMcpIds: ['weather'] },
      { showSuccessToast: false }
    )
  })

  it('blocks a local engineer send on a selected connector failure and keeps the draft context', async () => {
    mocks.agents = [
      {
        id: 'agent-1',
        name: '本地工程师',
        configuration: { engineer: { source: 'local', enabled: true } }
      },
      { id: 'craftsman-agent', name: 'User-renamed builtin', configuration: { builtin_role: 'assistant' } }
    ]
    mocks.bindings = ['broken-connector']
    render(<NewTaskPage />)
    await selectAgent()
    await waitFor(() => expect(mocks.agentProps?.sendDisabled).toBe(false))

    mocks.preflight.mockResolvedValueOnce({
      canRun: false,
      blockedBy: [{ kind: 'mcp', id: 'broken-connector', reason: 'inactive', message: '连接器连接失败' }]
    })
    const result = await getAgentOnSend()(undefined, {
      body: { userMessageParts: [{ type: 'text', text: '保留这段草稿' }] }
    })

    expect(result).toBe(false)
    expect(mocks.preflight).toHaveBeenLastCalledWith('agent-1', ['broken-connector'])
    expect(mocks.toastError).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '连接器连接失败',
        action: expect.objectContaining({ onClick: expect.any(Function) })
      })
    )
    expect(mocks.reuseOrCreateSession).not.toHaveBeenCalled()
    expect(mocks.agentProps?.agentId).toBe('agent-1')
  })

  it.each(['weather', 'missing'])(
    'drops an inactive or missing connector %s without enabling it',
    async (mcpServerId) => {
      mocks.routeSearch = { mode: 'agent', mcpServerId }
      mocks.servers = [{ id: 'weather', name: 'Weather', isActive: false }]
      render(<NewTaskPage />)
      await waitFor(() =>
        expect(mocks.navigate).toHaveBeenCalledWith({ to: '/app/new-task', search: { mode: 'agent' }, replace: true })
      )
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(mocks.updateAgent).not.toHaveBeenCalled()
      expect(await getAgentOnSend()(undefined, { body: {} })).toBe(false)
    }
  )

  it('keeps a skill launch while cached data still says the newly enabled skill is disabled', async () => {
    const skill = {
      id: 'skill-1',
      name: 'Review Helper',
      description: 'Review changes',
      folderName: 'review-helper',
      isGlobalEnabled: false,
      isEnabled: false
    }
    mocks.routeSearch = { mode: 'agent', skillId: skill.id }
    mocks.globalSkills = [skill]
    let finishRefresh!: () => void
    mocks.refetchLaunchSkill.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishRefresh = resolve
      })
    )
    const { rerender } = render(<NewTaskPage />)

    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(mocks.agentProps?.launchOptions).toBeUndefined()

    await act(async () => {
      mocks.launchSkillDetail = { ...skill, isGlobalEnabled: true }
      rerender(<NewTaskPage />)
      finishRefresh()
    })

    expect(mocks.agentProps?.launchOptions).toMatchObject({
      initialDraft: {
        text: 'Use the review-helper skill.',
        tokens: [expect.objectContaining({ label: 'Review Helper' })]
      }
    })
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(mocks.updateAgent).not.toHaveBeenCalled()
  })

  it('ignores a globally disabled skill even for a direct launch link', async () => {
    mocks.routeSearch = { mode: 'agent', skillId: 'skill-1' }
    mocks.globalSkills = [
      {
        id: 'skill-1',
        name: 'Review',
        description: 'Review changes',
        folderName: 'review',
        isGlobalEnabled: false,
        isEnabled: false
      }
    ]
    render(<NewTaskPage />)
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({ to: '/app/new-task', search: { mode: 'agent' }, replace: true })
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mocks.agentProps?.launchOptions).toBeUndefined()
    expect(mocks.updateAgent).not.toHaveBeenCalled()
  })

  it('rechecks the launch skill when the user switches agents', async () => {
    const skill = {
      id: 'skill-1',
      name: 'Review Helper',
      description: 'Review changes',
      folderName: 'review-helper',
      isGlobalEnabled: true,
      isEnabled: true
    }
    mocks.routeSearch = { mode: 'agent', skillId: skill.id }
    mocks.globalSkills = [skill]
    mocks.agentSkillsByAgent['craftsman-agent'] = [skill]
    render(<NewTaskPage />)

    await waitFor(() => expect(mocks.agentProps?.launchOptions).toBeDefined())
    await selectAgent()

    expect(mocks.agentProps?.sendDisabled).toBe(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mocks.updateAgent).not.toHaveBeenCalled()
    const draft = mocks.agentProps?.launchOptions as { initialDraft: { text: string } }
    await getAgentOnSend()(undefined, { body: { userMessageParts: [{ type: 'text', text: draft.initialDraft.text }] } })
    expect(mocks.updateAgent).toHaveBeenCalledWith({ skillUpdates: [{ skillId: skill.id, isEnabled: true }] })
  })

  it('prefills the skill creator task prompt after its skill token', async () => {
    const skill = {
      id: 'skill-creator-id',
      name: 'Skill Creator',
      description: 'Create skills',
      folderName: 'skill-creator',
      isGlobalEnabled: true,
      isEnabled: false
    }
    mocks.routeSearch = { mode: 'agent', skillId: skill.id }
    mocks.globalSkills = [skill]
    render(<NewTaskPage />)

    await waitFor(() => expect(mocks.agentProps?.launchOptions).toBeDefined())

    const draft = mocks.agentProps?.launchOptions as {
      initialDraft: { text: string; tokens: { textOffset: number }[] }
    }
    expect(draft.initialDraft.text).toBe('Use the skill-creator skill. 请帮我创建一个可以实现「……」的 skill')
    expect(draft.initialDraft.tokens[0].textOffset).toBe(0)
    expect(mocks.updateAgent).not.toHaveBeenCalled()
  })

  it('keeps an unavailable launch skill out of the composer', async () => {
    mocks.routeSearch = { mode: 'agent', skillId: 'missing-skill' }
    render(<NewTaskPage />)

    await waitFor(() => expect(mocks.agentProps?.agentId).toBe('craftsman-agent'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mocks.agentProps?.sendDisabled).toBe(true)
    expect(mocks.agentProps?.launchOptions).toBeUndefined()
  })

  it('replaces the current tab after a successful chat send clears its draft', async () => {
    render(<NewTaskPage />)

    const send = getChatOnSend()('hello')

    await waitFor(() => expect(mocks.seedChatMessages).toHaveBeenCalledWith([], { preserveActiveNode: undefined }))
    await expect(send).resolves.toBe(true)
    expect(mocks.streamOpen).toHaveBeenCalledWith('ai.stream.open', {
      trigger: 'submit-message',
      topicId: 'topic-1',
      mentionedModelIds: undefined,
      userMessageParts: [{ type: 'text', text: 'hello' }],
      targetMode: undefined,
      reasoningEffort: undefined,
      serviceTier: undefined
    })
    expect(mocks.navigate).not.toHaveBeenCalled()
    chatDraftCleared()
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/app/chat',
      search: { topicId: 'topic-1' },
      replace: true
    })
  })

  it('replaces the current tab after a successful agent send clears its draft', async () => {
    render(<NewTaskPage />)
    await selectAgent()

    const send = getAgentOnSend()(undefined, {
      body: { userMessageParts: [{ type: 'text', text: 'hello' }] }
    })

    await waitFor(() => expect(mocks.seedAgentMessages).toHaveBeenCalledWith([]))
    await expect(send).resolves.toBe(true)
    expect(mocks.streamOpen).toHaveBeenCalledWith('ai.stream.open', {
      trigger: 'submit-message',
      topicId: 'agent-session:session-1',
      userMessageParts: [{ type: 'text', text: 'hello' }],
      reasoningEffort: undefined,
      serviceTier: undefined
    })
    expect(mocks.navigate).not.toHaveBeenCalled()
    agentDraftCleared()
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/app/agents',
      search: { sessionId: 'session-1' },
      replace: true
    })
  })

  it('finishes a started chat send without reopening the stream when local synchronization fails', async () => {
    mocks.seedChatMessages.mockRejectedValueOnce(new Error('seed failed'))
    render(<NewTaskPage />)

    const first = getChatOnSend()('first')
    await waitFor(() => expect(mocks.seedChatMessages).toHaveBeenCalled())
    await expect(first).resolves.toBe(true)
    await expect(getChatOnSend()('second')).resolves.toBe(false)

    expect(mocks.streamOpen).toHaveBeenCalledTimes(1)
    chatDraftCleared()
    expect(mocks.navigate).toHaveBeenCalledTimes(1)
  })

  it('finishes a started agent send without reopening the stream when local synchronization fails', async () => {
    mocks.invalidateCache.mockRejectedValueOnce(new Error('invalidate failed'))
    render(<NewTaskPage />)
    await selectAgent()
    const options = { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } }

    const first = getAgentOnSend()(undefined, options)
    await waitFor(() => expect(mocks.seedAgentMessages).toHaveBeenCalled())
    await expect(first).resolves.toBe(true)
    await expect(getAgentOnSend()(undefined, options)).resolves.toBe(false)

    expect(mocks.streamOpen).toHaveBeenCalledTimes(1)
    agentDraftCleared()
    expect(mocks.navigate).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['topic creation fails', () => mocks.reuseOrCreateTopic.mockRejectedValueOnce(new Error('create failed'))],
    ['stream opening fails', () => mocks.streamOpen.mockRejectedValueOnce(new Error('open failed'))],
    ['stream opening is blocked', () => mocks.streamOpen.mockResolvedValueOnce({ mode: 'blocked', message: 'blocked' })]
  ])('keeps the chat draft when %s', async (_name, arrange) => {
    arrange()
    render(<NewTaskPage />)

    await expect(getChatOnSend()('hello')).resolves.toBe(false)

    expect(mocks.seedChatMessages).not.toHaveBeenCalled()
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it.each([
    ['session creation fails', () => mocks.reuseOrCreateSession.mockRejectedValueOnce(new Error('create failed'))],
    ['stream opening fails', () => mocks.streamOpen.mockRejectedValueOnce(new Error('open failed'))],
    ['stream opening is blocked', () => mocks.streamOpen.mockResolvedValueOnce({ mode: 'blocked', message: 'blocked' })]
  ])('keeps the agent draft when %s', async (_name, arrange) => {
    arrange()
    render(<NewTaskPage />)
    await selectAgent()

    await expect(
      getAgentOnSend()(undefined, { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } })
    ).resolves.toBe(false)

    expect(mocks.seedAgentMessages).not.toHaveBeenCalled()
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('prevents duplicate chat creation and stream opening while the first send is pending', async () => {
    let resolveCreation: ((value: { topic: { id: string } }) => void) | undefined
    mocks.reuseOrCreateTopic.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreation = resolve
      })
    )
    render(<NewTaskPage />)

    const first = getChatOnSend()('first')
    const second = getChatOnSend()('second')

    await expect(second).resolves.toBe(false)
    expect(mocks.reuseOrCreateTopic).toHaveBeenCalledTimes(1)

    await act(async () => resolveCreation?.({ topic: { id: 'topic-1' } }))
    await expect(first).resolves.toBe(true)
    expect(mocks.streamOpen).toHaveBeenCalledTimes(1)
  })

  it('ignores assistant changes after chat acknowledgement while seed synchronization is pending', async () => {
    let resolveSeed: (() => void) | undefined
    mocks.seedChatMessages.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveSeed = resolve
      })
    )
    render(<NewTaskPage />)

    const send = getChatOnSend()('hello')
    await waitFor(() => expect(mocks.seedChatMessages).toHaveBeenCalled())
    act(() => getChatOnAssistantChange()('assistant-1'))

    expect(mocks.chatProps?.assistantId).toBe('assistant-2')
    expect(mocks.setLastUsedAssistantId).not.toHaveBeenCalled()

    await act(async () => resolveSeed?.())
    await expect(send).resolves.toBe(true)
    chatDraftCleared()
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/app/chat',
      search: { topicId: 'topic-1' },
      replace: true
    })
  })

  it('abandons a pending chat send when the page unmounts', async () => {
    let resolveCreation: ((value: { topic: { id: string } }) => void) | undefined
    mocks.reuseOrCreateTopic.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreation = resolve
      })
    )
    const view = render(<NewTaskPage />)

    const send = getChatOnSend()('hello')
    view.unmount()
    await act(async () => resolveCreation?.({ topic: { id: 'stale-topic' } }))

    await expect(send).resolves.toBe(false)
    expect(mocks.streamOpen).not.toHaveBeenCalled()
    expect(mocks.seedChatMessages).not.toHaveBeenCalled()
  })

  it('reuses the created chat topic when stream opening fails and the user retries', async () => {
    mocks.streamOpen.mockRejectedValueOnce(new Error('open failed'))
    render(<NewTaskPage />)

    await expect(getChatOnSend()('first')).resolves.toBe(false)
    const retry = getChatOnSend()('second')
    await waitFor(() => expect(mocks.seedChatMessages).toHaveBeenCalled())
    await expect(retry).resolves.toBe(true)

    expect(mocks.reuseOrCreateTopic).toHaveBeenCalledTimes(1)
    expect(mocks.streamOpen).toHaveBeenCalledTimes(2)
  })

  it('does not overwrite a manual builtin agent choice with the fallback model', async () => {
    render(<NewTaskPage />)
    await selectAgent()
    act(() => getAgentOnChange()('craftsman-agent'))
    mocks.updateModel.mockClear()
    const select = mocks.agentProps?.onDraftModelSelect as (model: { id: string }) => Promise<void>
    await act(async () => select({ id: 'provider::selected' }))
    expect(mocks.updateModel).toHaveBeenCalledExactlyOnceWith(
      { agentId: 'craftsman-agent', modelId: 'provider::selected' },
      { showSuccessToast: false }
    )
    act(() => getAgentOnChange()('agent-1'))
    expect(mocks.agentProps?.resolvedModel).not.toMatchObject({ id: 'provider::selected' })
  })

  it('keeps the previous model on save failure and allows retry without starting a session', async () => {
    mocks.agentModel = 'provider::old'
    render(<NewTaskPage />)
    await selectAgent()
    mocks.updateModel.mockResolvedValueOnce(undefined)
    const select = mocks.agentProps?.onDraftModelSelect as (model: { id: string }) => Promise<void>
    await act(async () => select({ id: 'provider::selected' }))
    expect(mocks.agentProps?.resolvedModel).toMatchObject({ id: 'provider::old' })
    await act(async () => select({ id: 'provider::selected' }))
    expect(mocks.updateModel).toHaveBeenCalledTimes(2)
    expect(mocks.agentProps?.resolvedModel).toMatchObject({ id: 'provider::selected' })
    expect(mocks.reuseOrCreateSession).not.toHaveBeenCalled()
  })

  it('blocks sending and duplicate picks until the selected model is saved', async () => {
    mocks.agentModel = 'provider::old'
    render(<NewTaskPage />)
    await selectAgent()
    let finish!: () => void
    mocks.updateModel.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ id: 'agent-1' })
      })
    )
    const select = mocks.agentProps?.onDraftModelSelect as (model: { id: string }) => Promise<void>
    let pending!: Promise<void>
    act(() => {
      pending = select({ id: 'provider::selected' })
      void select({ id: 'provider::another' })
    })
    expect(mocks.agentProps?.sendDisabled).toBe(true)
    expect(mocks.agentProps?.canChangeModel).toBe(false)
    await expect(getAgentOnSend()(undefined, { body: { userMessageParts: [] } })).resolves.toBe(false)
    expect(mocks.reuseOrCreateSession).not.toHaveBeenCalled()
    expect(mocks.updateModel).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish()
      await pending
    })
    expect(mocks.agentProps?.canChangeModel).toBe(true)
    expect(mocks.agentProps?.resolvedModel).toMatchObject({ id: 'provider::selected' })
  })

  it('saves the selected agent default immediately and applies it to the real session before streaming', async () => {
    mocks.agentModel = 'provider::old'
    render(<NewTaskPage />)
    await selectAgent()
    const selectModel = mocks.agentProps?.onDraftModelSelect as (model: { id: string }) => Promise<void>
    await act(async () => selectModel({ id: 'provider::selected' }))
    expect(mocks.updateModel).toHaveBeenCalledExactlyOnceWith(
      { agentId: 'agent-1', modelId: 'provider::selected' },
      { showSuccessToast: false }
    )

    expect(mocks.agentProps?.resolvedModel).toMatchObject({ id: 'provider::selected' })
    expect(mocks.updateSession).not.toHaveBeenCalled()
    expect(mocks.reuseOrCreateSession).not.toHaveBeenCalled()
    mocks.streamOpen.mockImplementationOnce(async () => {
      expect(mocks.updateSession).toHaveBeenCalledWith(
        { id: 'session-1', model: 'provider::selected' },
        { showSuccessToast: false }
      )
      return { mode: 'started', reservedMessages: [] }
    })
    let sent!: Promise<boolean>
    act(() => {
      sent = getAgentOnSend()(undefined, { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } })
    })
    await waitFor(() => expect(mocks.seedAgentMessages).toHaveBeenCalled())
    await expect(sent).resolves.toBe(true)
    expect(mocks.streamOpen).toHaveBeenCalledTimes(1)
    expect(mocks.updateModel).toHaveBeenCalledTimes(1)
  })

  it('prevents duplicate agent creation and stream opening while the first send is pending', async () => {
    let resolveCreation:
      | ((value: { session: { id: string }; deletedDuplicateSessionIds: string[] }) => void)
      | undefined
    mocks.reuseOrCreateSession.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreation = resolve
      })
    )
    render(<NewTaskPage />)
    await selectAgent()
    const options = { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } }

    const first = getAgentOnSend()(undefined, options)
    const second = getAgentOnSend()(undefined, options)

    await expect(second).resolves.toBe(false)
    expect(mocks.reuseOrCreateSession).toHaveBeenCalledTimes(1)

    await act(async () => resolveCreation?.({ session: { id: 'session-1' }, deletedDuplicateSessionIds: [] }))
    await expect(first).resolves.toBe(true)
    expect(mocks.streamOpen).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['agent', () => getAgentOnChange()('agent-2')],
    ['workspace', () => getAgentOnWorkspaceChange()('workspace-1')]
  ])(
    'ignores %s changes after agent acknowledgement while seed synchronization is pending',
    async (_target, changeTarget) => {
      let resolveSeed: (() => void) | undefined
      mocks.seedAgentMessages.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveSeed = resolve
        })
      )
      render(<NewTaskPage />)
      await selectAgent()

      const send = getAgentOnSend()(undefined, {
        body: { userMessageParts: [{ type: 'text', text: 'hello' }] }
      })
      await waitFor(() => expect(mocks.seedAgentMessages).toHaveBeenCalled())
      act(changeTarget)

      expect(mocks.agentProps?.agentId).toBe('agent-1')
      expect(mocks.agentProps?.workspaceId).toBeNull()

      await act(async () => resolveSeed?.())
      await expect(send).resolves.toBe(true)
      agentDraftCleared()
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/app/agents',
        search: { sessionId: 'session-1' },
        replace: true
      })
    }
  )

  it('reuses the created agent session after an open failure', async () => {
    render(<NewTaskPage />)
    await selectAgent()
    const options = { body: { userMessageParts: [{ type: 'text', text: 'hello' }] } }
    mocks.streamOpen.mockRejectedValueOnce(new Error('open failed'))

    await expect(getAgentOnSend()(undefined, options)).resolves.toBe(false)
    const retry = getAgentOnSend()(undefined, options)
    await waitFor(() => expect(mocks.seedAgentMessages).toHaveBeenCalled())
    await expect(retry).resolves.toBe(true)

    expect(mocks.reuseOrCreateSession).toHaveBeenCalledTimes(1)
    expect(mocks.streamOpen).toHaveBeenCalledTimes(2)
  })
})
