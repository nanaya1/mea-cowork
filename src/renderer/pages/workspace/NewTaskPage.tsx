import { useNavigate, useSearch } from '@tanstack/react-router'
import { Bot, MessageSquare } from 'lucide-react'
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import {
  type AgentComposerLaunchOptions,
  type AgentComposerSendOptions,
  AgentHomeComposer
} from '@renderer/components/composer/variants/AgentComposer'
import { agentSkillToComposerToken } from '@renderer/components/composer/variants/agentComposerTokens'
import { ChatPlacementComposer } from '@renderer/components/composer/variants/ChatComposer'
import { QuickPanelProvider, useQuickPanel } from '@renderer/components/QuickPanel'
import { usePersistCache } from '@renderer/data/hooks/useCache'
import { useInvalidateCache, useQuery } from '@renderer/data/hooks/useDataApi'
import { usePreference } from '@renderer/data/hooks/usePreference'
import { useAgent, useUpdateAgent } from '@renderer/hooks/agent/useAgent'
import { useUpdateSession } from '@renderer/hooks/agent/useSession'
import { useAgentMutationsById } from '@renderer/hooks/resourceCatalog'
import { useAgentSessionsSource, useAssistantTopicsSource } from '@renderer/hooks/resourceViewSources'
import { useCloseConversationTabs, useCurrentTabId } from '@renderer/hooks/tab'
import { useAgentSessionParts } from '@renderer/hooks/useAgentSessionParts'
import { useAssistant, useAssistants } from '@renderer/hooks/useAssistant'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useModelById } from '@renderer/hooks/useModel'
import { useProviders } from '@renderer/hooks/useProvider'
import { useInstalledSkills } from '@renderer/hooks/useSkills'
import { useTopicMessages } from '@renderer/hooks/useTopicMessages'
import { useTopicMessagesCache } from '@renderer/hooks/useTopicMessagesCache'
import { ipcApi } from '@renderer/ipc'
import { getStreamBlockedMessage } from '@renderer/services/aiTransport'
import { toast } from '@renderer/services/toast'
import { buildAgentSessionTopicId } from '@renderer/utils/agentSession'
import { LAST_USED_ASSISTANT_CACHE_KEY, resolveDefaultAssistant } from '@renderer/utils/assistant'
import { formatErrorMessageWithPrefix } from '@renderer/utils/error'
import { BUILTIN_AGENT_ROLE } from '@shared/ai/builtinAgent'
import type { AiStreamOpenResponse } from '@shared/ai/transport'
import { AGENTS_MAX_LIMIT } from '@shared/data/api/schemas/agents'
import type { AgentSessionEntity } from '@shared/data/api/schemas/agentSessions'
import {
  AGENT_WORKSPACE_TYPE,
  type AgentSessionWorkspaceSource,
  type AgentWorkspaceEntity
} from '@shared/data/api/schemas/agentWorkspaces'
import { getSkillDescription, getSkillDisplayName } from '@shared/data/api/schemas/skills'
import { isUniqueModelId, parseUniqueModelId, type Model, type UniqueModelId } from '@shared/data/types/model'
import { isBlockedCherryProvider } from '@shared/utils/cherryServiceUrl'

function isBlockedDefaultModel(id: string): boolean {
  return isUniqueModelId(id) && isBlockedCherryProvider(parseUniqueModelId(id).providerId)
}

const logger = loggerService.withContext('NewTaskPage')

type ChatSeed = ReturnType<typeof useTopicMessagesCache>['seedReservedMessages']
type AgentSeed = ReturnType<typeof useAgentSessionParts>['seedReservedMessages']
type TaskMode = 'chat' | 'agent'

function NewTaskQuickPanelFill({ children }: { children: ReactNode }) {
  const { setFillToAvailableHeight } = useQuickPanel()

  useLayoutEffect(() => {
    setFillToAvailableHeight(true)
    return () => setFillToAvailableHeight(false)
  }, [setFillToAvailableHeight])

  return children
}

export default function NewTaskPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const routeSearch = useSearch({ from: '/app/new-task' })
  const routeMode = routeSearch.mode ?? 'agent'
  const [taskMode, setTaskMode] = useState<TaskMode>(routeMode)
  const [consumedSkillId, setConsumedSkillId] = useState<string | null>(null)
  const launchSkillId = routeSearch.skillId
  const skillLaunch = useMemo(
    () => (launchSkillId && consumedSkillId !== launchSkillId ? { skillId: launchSkillId } : null),
    [consumedSkillId, launchSkillId]
  )
  const [checkedSkillLaunch, setCheckedSkillLaunch] = useState<{
    launch: NonNullable<typeof skillLaunch>
    failed: boolean
  } | null>(null)
  const currentTabId = useCurrentTabId()
  const invalidateCache = useInvalidateCache()
  const closeConversationTabs = useCloseConversationTabs()
  const { reuseOrCreateTopic } = useAssistantTopicsSource()
  const { reuseOrCreateSession } = useAgentSessionsSource()
  const ownerKey = currentTabId ?? 'standalone'
  const chatDraftScopeKey = `new-task:${ownerKey}:chat`
  const agentDraftScopeKey = `new-task:${ownerKey}:agent`
  const temporaryAgentSessionId = `${agentDraftScopeKey}:pending`

  const { assistants, hasLoaded, isLoading, isRefreshing } = useAssistants()
  const [lastUsedAssistantId, setLastUsedAssistantId] = usePersistCache(LAST_USED_ASSISTANT_CACHE_KEY)
  const defaultChatAssistantId = useMemo(
    () => resolveDefaultAssistant(assistants, { lastUsedAssistantId }).assistantId ?? null,
    [assistants, lastUsedAssistantId]
  )
  const isAssistantListResolved = hasLoaded && !isLoading && !isRefreshing
  const [chatAssistantId, setChatAssistantId] = useState<string | null>(() => defaultChatAssistantId)
  const chatContext = useAssistant(chatAssistantId, { loadDefaultModel: true })
  const { providers } = useProviders()
  const {
    data: agentsData,
    isLoading: agentsLoading,
    isRefreshing: agentsRefreshing
  } = useQuery('/agents', { query: { limit: AGENTS_MAX_LIMIT } })
  const {
    data: launchSkill,
    isRefreshing: launchSkillRefreshing,
    error: launchSkillError,
    refetch: refetchLaunchSkill
  } = useQuery('/skills/:skillId', {
    params: { skillId: launchSkillId ?? '' },
    enabled: skillLaunch !== null,
    swrOptions: { keepPreviousData: false, revalidateOnMount: false, revalidateIfStale: false }
  })
  useEffect(() => {
    if (!skillLaunch) return
    // The catalog and task page can hold different snapshots just after a global toggle.
    let active = true
    const complete = (failed: boolean) => {
      if (active) setCheckedSkillLaunch({ launch: skillLaunch, failed })
    }
    void refetchLaunchSkill().then(
      () => complete(false),
      () => complete(true)
    )
    return () => {
      active = false
    }
  }, [refetchLaunchSkill, skillLaunch])
  const defaultAgentId = useMemo(
    () =>
      agentsData?.items.find((candidate) => candidate.configuration?.builtin_role === BUILTIN_AGENT_ROLE.ASSISTANT)
        ?.id ?? null,
    [agentsData]
  )
  const [agentId, setAgentId] = useState<string | null>(null)
  const [draftAgentModelId, setDraftAgentModelId] = useState<UniqueModelId | null>(null)
  const [savingAgentModel, setSavingAgentModel] = useState(false)
  const savingAgentModelRef = useRef(false)
  const { agent, isLoading: agentLoading } = useAgent(agentId)
  const { updateModel } = useUpdateAgent()
  const { updateSession } = useUpdateSession()
  const [defaultModelId] = usePreference('chat.default_model_id')
  const { assistant: chatAssistant, setModel: setChatModel } = chatContext
  const shouldProvisionChatModel =
    taskMode === 'chat' &&
    chatAssistant?.id === chatAssistantId &&
    chatAssistant.builtinRole === 'assistant' &&
    !chatAssistant.modelId &&
    !!defaultModelId &&
    !isBlockedDefaultModel(defaultModelId)
  const { model: defaultChatModel } = useModelById(shouldProvisionChatModel ? (defaultModelId as UniqueModelId) : null)
  const { model: agentModel, isLoading: agentModelLoading } = useModelById(draftAgentModelId ?? agent?.model)
  const {
    skills: agentSkills,
    loading: agentSkillsLoading,
    refreshing: agentSkillsRefreshing,
    error: agentSkillsError
  } = useInstalledSkills(agentId ?? undefined, { enabled: Boolean(routeSearch.skillId && agentId) })
  const { updateAgent } = useAgentMutationsById(agentId ?? '')
  const {
    mcpServers,
    isLoading: connectorsLoading,
    error: connectorsError
  } = useMcpServers(undefined, {
    enabled: Boolean(routeSearch.mcpServerId)
  })
  const connector = mcpServers.find((server) => server.id === routeSearch.mcpServerId)
  const [draftMcpIds, setDraftMcpIds] = useState<string[] | undefined>()
  const selectedMcpIds = useMemo(() => {
    if (draftMcpIds) return draftMcpIds
    const bound = agent?.configuration?.builtin_role === BUILTIN_AGENT_ROLE.ASSISTANT ? (agent.mcps ?? []) : []
    return connector && !bound.includes(connector.id) ? [...bound, connector.id] : bound
  }, [draftMcpIds, agent, connector])
  const [agentWorkspaceId, setAgentWorkspaceId] = useState<string | null>(null)
  const { data: agentWorkspaces = [] } = useQuery('/agent-workspaces')
  const selectedWorkspace = useMemo(
    () => agentWorkspaces.find((workspace) => workspace.id === agentWorkspaceId),
    [agentWorkspaceId, agentWorkspaces]
  )
  const hasPendingSkillLaunch = skillLaunch !== null
  const skillLaunchChecked = checkedSkillLaunch?.launch === skillLaunch
  const launchLoading = Boolean(
    (hasPendingSkillLaunch &&
      (!skillLaunchChecked || launchSkillRefreshing || agentSkillsLoading || agentSkillsRefreshing)) ||
    (routeSearch.mcpServerId && connectorsLoading) ||
    ((hasPendingSkillLaunch || routeSearch.mcpServerId) && agentLoading)
  )
  const launchUnavailable = Boolean(
    (hasPendingSkillLaunch &&
      skillLaunchChecked &&
      (checkedSkillLaunch.failed || launchSkillError || agentSkillsError || !launchSkill?.isGlobalEnabled)) ||
    (routeSearch.mcpServerId && (connectorsError || !connector?.isActive))
  )
  const isSkillBound = agentSkills.some((skill) => skill.id === launchSkillId && skill.isEnabled)
  // A saved link can outlive the resource or its enabled state. Drop it without changing any switches.
  useEffect(() => {
    if (launchLoading || !launchUnavailable) return
    void navigate({ to: '/app/new-task', search: { mode: routeMode }, replace: true })
  }, [launchLoading, launchUnavailable, navigate, routeMode])

  const resolvedLaunchSkillId = launchSkill?.id
  const launchSkillName = launchSkill
    ? getSkillDisplayName(launchSkill, i18n.resolvedLanguage ?? i18n.language)
    : undefined
  const launchSkillDescription = launchSkill
    ? (getSkillDescription(launchSkill, i18n.resolvedLanguage ?? i18n.language) ?? undefined)
    : undefined
  const launchSkillFolderName = launchSkill?.folderName
  const skillLaunchOptions = useMemo<AgentComposerLaunchOptions | undefined>(() => {
    if (!resolvedLaunchSkillId || !launchSkillName || !launchSkillFolderName || !hasPendingSkillLaunch) return undefined

    const token = agentSkillToComposerToken({
      name: launchSkillName,
      description: launchSkillDescription ?? undefined,
      filename: launchSkillFolderName
    })
    const initialText =
      launchSkillFolderName === 'skill-creator'
        ? `${token.promptText} ${t('workspace.newTask.skillCreatorPrompt')}`
        : (token.promptText ?? `Use the ${launchSkillFolderName} skill.`)
    return {
      initialDraft: {
        text: initialText,
        tokens: [{ ...token, index: 0, textOffset: 0 }]
      },
      onSent: () => setConsumedSkillId(resolvedLaunchSkillId)
    }
  }, [hasPendingSkillLaunch, launchSkillDescription, launchSkillFolderName, launchSkillName, resolvedLaunchSkillId, t])

  useEffect(() => {
    setTaskMode(routeMode)
  }, [routeMode])

  const [chatTopicId, setChatTopicId] = useState('')
  const chatMessages = useTopicMessages(chatTopicId, { enabled: !!chatTopicId, fetchOnMount: false })
  const { seedReservedMessages: seedChatMessages } = useTopicMessagesCache({
    topicId: chatTopicId,
    mutate: chatMessages.mutate
  })
  const [agentSessionId, setAgentSessionId] = useState('')
  const { seedReservedMessages: seedAgentMessages } = useAgentSessionParts(agentSessionId, {
    enabled: !!agentSessionId,
    fetchOnMount: false
  })

  const chatSeedRef = useRef<{ id: string; seed: ChatSeed }>({ id: '', seed: seedChatMessages })
  const agentSeedRef = useRef<{ id: string; seed: AgentSeed }>({ id: '', seed: seedAgentMessages })
  const chatSeedWaiterRef = useRef<((seed: ChatSeed) => void) | null>(null)
  const agentSeedWaiterRef = useRef<((seed: AgentSeed) => void) | null>(null)
  useEffect(() => {
    chatSeedRef.current = { id: chatTopicId, seed: seedChatMessages }
    chatSeedWaiterRef.current?.(seedChatMessages)
    chatSeedWaiterRef.current = null
  }, [chatTopicId, seedChatMessages])
  useEffect(() => {
    agentSeedRef.current = { id: agentSessionId, seed: seedAgentMessages }
    agentSeedWaiterRef.current?.(seedAgentMessages)
    agentSeedWaiterRef.current = null
  }, [agentSessionId, seedAgentMessages])

  const waitForChatSeed = useCallback((topicId: string) => {
    if (chatSeedRef.current.id === topicId) return Promise.resolve(chatSeedRef.current.seed)
    return new Promise<ChatSeed>((resolve) => {
      chatSeedWaiterRef.current = resolve
      setChatTopicId(topicId)
    })
  }, [])
  const waitForAgentSeed = useCallback((sessionId: string) => {
    if (agentSeedRef.current.id === sessionId) return Promise.resolve(agentSeedRef.current.seed)
    return new Promise<AgentSeed>((resolve) => {
      agentSeedWaiterRef.current = resolve
      setAgentSessionId(sessionId)
    })
  }, [])

  const chatInFlightRef = useRef(false)
  const agentInFlightRef = useRef(false)
  const chatEpochRef = useRef(0)
  const agentEpochRef = useRef(0)
  const chatSelectionInitializedRef = useRef(false)
  const agentSelectionInitializedRef = useRef(false)
  const chatPlaceholderRef = useRef<{ target: string; topicId: string } | null>(null)
  const agentPlaceholderRef = useRef<{ target: string; session: AgentSessionEntity } | null>(null)
  // MEA:new-task-composer-layout Keep the composer mounted until the sent draft is cleared.
  const pendingNavigationRef = useRef<Partial<Record<TaskMode, () => void>>>({})
  const handleDraftCleared = useCallback((mode: TaskMode) => {
    const openConversation = pendingNavigationRef.current[mode]
    if (!openConversation) return
    pendingNavigationRef.current = {}
    openConversation()
  }, [])

  useEffect(() => {
    if (!isAssistantListResolved || chatSelectionInitializedRef.current) return
    chatSelectionInitializedRef.current = true
    chatEpochRef.current += 1
    setChatAssistantId(defaultChatAssistantId)
  }, [defaultChatAssistantId, isAssistantListResolved])

  useEffect(() => {
    if (!agentsData || agentsLoading || agentsRefreshing || agentSelectionInitializedRef.current) return
    agentSelectionInitializedRef.current = true
    setAgentId(defaultAgentId)
  }, [agentsData, agentsLoading, agentsRefreshing, defaultAgentId])

  // MEA:new-task-chat-default-model Persist the default so the first message uses the selected model.
  const chatModelProvisioning = useRef(false)
  useEffect(() => {
    if (!shouldProvisionChatModel || !defaultChatModel?.isEnabled || chatModelProvisioning.current) return
    const update = setChatModel(defaultChatModel)
    if (!update) return
    chatModelProvisioning.current = true
    void update
      .catch((error: unknown) => logger.error('Failed to set the builtin chat assistant model', error as Error))
      .finally(() => {
        chatModelProvisioning.current = false
      })
  }, [defaultChatModel, setChatModel, shouldProvisionChatModel])

  // The builtin craftsman agent is seeded with model: null (the managed CherryAI
  // default cannot drive the agent runtime), so a fresh install lands here with
  // no model. Persist the user's default model onto it — the same write path as
  // picking a model in the composer — so the first send works without a manual
  // model selection. Managed-CherryAI-only installs keep the explicit gap.
  const agentModelProvisionedRef = useRef<string | null>(null)
  useEffect(() => {
    if (agentId !== defaultAgentId || !agentId || agentsLoading) return
    if (
      agent?.model ||
      agentLoading ||
      draftAgentModelId ||
      savingAgentModelRef.current ||
      agentModelProvisionedRef.current === agentId
    )
      return
    const fallbackModelId = (defaultModelId ?? null) as UniqueModelId | null
    if (!fallbackModelId || isBlockedDefaultModel(fallbackModelId)) return
    agentModelProvisionedRef.current = agentId
    void updateModel({ agentId, modelId: fallbackModelId }, { showSuccessToast: false }).then((saved) => {
      if (!saved && agentModelProvisionedRef.current === agentId) agentModelProvisionedRef.current = null
    })
  }, [agent, agentId, agentLoading, agentsLoading, defaultAgentId, defaultModelId, draftAgentModelId, updateModel])

  useEffect(
    () => () => {
      chatEpochRef.current += 1
      agentEpochRef.current += 1
    },
    []
  )

  const handleChatSend = useCallback(
    async (text: string, options?: Parameters<ComponentProps<typeof ChatPlacementComposer>['onSend']>[1]) => {
      if (chatInFlightRef.current) return false
      chatInFlightRef.current = true
      const epoch = chatEpochRef.current
      const isCurrent = () => chatEpochRef.current === epoch
      const target = chatAssistantId ?? ''
      try {
        let topicId = chatPlaceholderRef.current?.target === target ? chatPlaceholderRef.current.topicId : undefined
        if (!topicId) {
          const result = await reuseOrCreateTopic(chatAssistantId)
          if (!isCurrent()) return false
          topicId = result.topic.id
          chatPlaceholderRef.current = { target, topicId }
        }
        const ack = await ipcApi.request('ai.stream.open', {
          trigger: 'submit-message',
          topicId,
          mentionedModelIds: options?.mentionedModels,
          userMessageParts: options?.userMessageParts ?? [{ type: 'text', text }],
          targetMode: options?.chatTarget?.mode,
          reasoningEffort: options?.reasoningEffort,
          serviceTier: options?.serviceTier,
          ...(options?.fastMode ? { fastMode: true } : {})
        })
        if (!isCurrent()) return false
        if (ack.mode === 'blocked') {
          toast.error(getStreamBlockedMessage(ack))
          chatInFlightRef.current = false
          return false
        }
        try {
          const seed = await waitForChatSeed(topicId)
          await seed(ack.reservedMessages ?? [], { preserveActiveNode: ack.preserveActiveNode })
          await invalidateCache(['/topics', `/topics/${topicId}`])
        } catch (error) {
          logger.error('Failed to synchronize started chat task', error as Error)
        }
        if (!isCurrent()) return false
        pendingNavigationRef.current.chat = () => {
          void navigate({ to: '/app/chat', search: { topicId }, replace: true })
        }
        return true
      } catch (error) {
        if (!isCurrent()) return false
        logger.error('Failed to start chat task', error as Error)
        toast.error(formatErrorMessageWithPrefix(error, t('common.error')))
        chatInFlightRef.current = false
        return false
      }
    },
    [chatAssistantId, invalidateCache, navigate, reuseOrCreateTopic, t, waitForChatSeed]
  )

  const workspaceSource = useMemo<AgentSessionWorkspaceSource>(
    () =>
      agentWorkspaceId
        ? { type: AGENT_WORKSPACE_TYPE.USER, workspaceId: agentWorkspaceId }
        : { type: AGENT_WORKSPACE_TYPE.SYSTEM },
    [agentWorkspaceId]
  )
  const workspaceTarget = agentWorkspaceId ?? AGENT_WORKSPACE_TYPE.SYSTEM
  const handleAgentSend = useCallback(
    async (_message?: { text: string }, options?: AgentComposerSendOptions) => {
      if (
        launchLoading ||
        launchUnavailable ||
        !agentId ||
        !options?.body ||
        agentInFlightRef.current ||
        savingAgentModelRef.current
      )
        return false
      agentInFlightRef.current = true
      const epoch = agentEpochRef.current
      const isCurrent = () => agentEpochRef.current === epoch
      const target = `${agentId}:${workspaceTarget}`
      try {
        // Only bind on submission. Opening a launch URL must not change the agent.
        const skillPrompt = skillLaunchOptions?.initialDraft?.text
        const needsSkill =
          launchSkill &&
          !isSkillBound &&
          skillPrompt &&
          options.body.userMessageParts.some((part) => part.type === 'text' && part.text.includes(skillPrompt))
        const needsConnector =
          connector && selectedMcpIds.includes(connector.id) && agent && !agent.mcps?.includes(connector.id)
        if (needsSkill || needsConnector) {
          await updateAgent({
            ...(needsSkill && { skillUpdates: [{ skillId: launchSkill.id, isEnabled: true }] }),
            ...(needsConnector && { mcps: [...(agent.mcps ?? []), connector.id] })
          })
          if (!isCurrent()) return false
        }
        let session = agentPlaceholderRef.current?.target === target ? agentPlaceholderRef.current.session : undefined
        if (!session) {
          const result = await reuseOrCreateSession(agentId, workspaceSource)
          if (!isCurrent()) return false
          session = result.session
          agentPlaceholderRef.current = { target, session }
          closeConversationTabs('agents', result.deletedDuplicateSessionIds)
        }
        const changeModel = draftAgentModelId && session.model !== draftAgentModelId
        const changeMcps = selectedMcpIds.length > 0 || Boolean(session.selectedMcpIds?.length)
        if (changeModel || changeMcps) {
          const updated = await updateSession(
            {
              id: session.id,
              ...(changeModel && { model: draftAgentModelId }),
              ...(changeMcps && { selectedMcpIds })
            },
            { showSuccessToast: false }
          )
          if (!isCurrent()) return false
          if (!updated) {
            agentInFlightRef.current = false
            return false
          }
          session = updated
          agentPlaceholderRef.current = { target, session }
        }
        const ack: AiStreamOpenResponse = await ipcApi.request('ai.stream.open', {
          trigger: 'submit-message',
          topicId: buildAgentSessionTopicId(session.id),
          userMessageParts: options.body.userMessageParts,
          reasoningEffort: options.body.reasoningEffort,
          serviceTier: options.body.serviceTier,
          ...(options.body.fastMode ? { fastMode: true } : {})
        })
        if (!isCurrent()) return false
        if (ack.mode === 'blocked') {
          toast.error(getStreamBlockedMessage(ack))
          agentInFlightRef.current = false
          return false
        }
        try {
          const seed = await waitForAgentSeed(session.id)
          await seed(ack.reservedMessages ?? [])
          await invalidateCache(['/agent-sessions', `/agent-sessions/${session.id}`, '/agent-workspaces'])
        } catch (error) {
          logger.error('Failed to synchronize started agent task', error as Error)
        }
        if (!isCurrent()) return false
        const sessionId = session.id
        pendingNavigationRef.current.agent = () => {
          void navigate({ to: '/app/agents', search: { sessionId }, replace: true })
        }
        return true
      } catch (error) {
        if (!isCurrent()) return false
        logger.error('Failed to start agent task', error as Error)
        toast.error(formatErrorMessageWithPrefix(error, t('agent.session.create.error.failed')))
        agentInFlightRef.current = false
        return false
      }
    },
    [
      agentId,
      closeConversationTabs,
      agent,
      connector,
      selectedMcpIds,
      isSkillBound,
      launchLoading,
      launchSkill,
      launchUnavailable,
      skillLaunchOptions,
      updateAgent,
      draftAgentModelId,
      invalidateCache,
      navigate,
      reuseOrCreateSession,
      t,
      updateSession,
      waitForAgentSeed,
      workspaceSource,
      workspaceTarget
    ]
  )

  const handleChatAssistantChange = useCallback(
    (nextAssistantId: string | null) => {
      if (chatInFlightRef.current) return
      chatEpochRef.current += 1
      chatPlaceholderRef.current = null
      setChatAssistantId(nextAssistantId)
      setLastUsedAssistantId(nextAssistantId)
    },
    [setLastUsedAssistantId]
  )
  const handleAgentChange = useCallback((nextAgentId: string | null) => {
    if (agentInFlightRef.current || savingAgentModelRef.current) return
    agentSelectionInitializedRef.current = true
    agentEpochRef.current += 1
    agentPlaceholderRef.current = null
    setDraftAgentModelId(null)
    setDraftMcpIds(undefined)
    setAgentId(nextAgentId)
  }, [])
  const handleDraftModelSelect = useCallback(
    async (model: Model) => {
      if (!agentId || agent?.id !== agentId || agentInFlightRef.current || savingAgentModelRef.current) return
      savingAgentModelRef.current = true
      setSavingAgentModel(true)
      try {
        const saved = await updateModel({ agentId, modelId: model.id }, { showSuccessToast: false })
        if (saved) setDraftAgentModelId(model.id)
      } finally {
        savingAgentModelRef.current = false
        setSavingAgentModel(false)
      }
    },
    [agentId, agent?.id, updateModel]
  )
  const handleWorkspaceChange = useCallback((workspaceId: string | null) => {
    if (agentInFlightRef.current) return
    agentEpochRef.current += 1
    agentPlaceholderRef.current = null
    setAgentWorkspaceId(workspaceId)
  }, [])
  const agentWorkspace = selectedWorkspace
    ? selectedWorkspace
    : ({ type: AGENT_WORKSPACE_TYPE.SYSTEM } satisfies Pick<AgentWorkspaceEntity, 'type'>)

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-background">
      {/* <header className="flex h-(--navbar-height) shrink-0 items-center border-border-subtle border-b px-5">
        <h1 className="font-medium text-sm">{t('workspace.newTask.title')}</h1>
      </header> */}
      <main
        data-composer-dock-layer=""
        className="flex min-h-[520px] flex-1 items-center justify-center px-6 pt-12 pb-[10vh]">
        <div className="w-full max-w-2xl">
          <div className="text-center">
            <h2 className="font-semibold text-2xl tracking-tight">{t('workspace.newTask.heading')}</h2>
          </div>
          <Tabs
            value={taskMode}
            onValueChange={(value) => setTaskMode(value as TaskMode)}
            className="mt-5 gap-8 [&_[data-ui~='part:composer-input']]:min-h-24!">
            <TabsList className="mx-auto flex w-fit rounded-lg bg-muted p-1">
              <TabsTrigger value="chat" className="flex h-8 items-center gap-2 rounded-md px-4 text-sm">
                <MessageSquare size={15} />
                {t('workspace.newTask.chat.title')}
              </TabsTrigger>
              <TabsTrigger value="agent" className="flex h-8 items-center gap-2 rounded-md px-4 text-sm">
                <Bot size={15} />
                {t('workspace.newTask.agent.title')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="chat" forceMount className="mt-4 data-[state=inactive]:hidden">
              <QuickPanelProvider>
                <NewTaskQuickPanelFill>
                  <ChatPlacementComposer
                    placement="home"
                    scopeKey={chatDraftScopeKey}
                    assistantId={chatAssistantId ?? undefined}
                    resolvedContext={chatContext}
                    resolvedProviders={providers}
                    // MEA:new-task-composer-layout 固定默认助手，模型选择器靠近发送按钮。
                    showAssistantControl={false}
                    // MEA:new-task-composer-layout 隐藏空的下方控制行。
                    modelControlInSendAccessory
                    hideBelowControls
                    onDraftAssistantChange={handleChatAssistantChange}
                    onSend={handleChatSend}
                    onDraftCleared={() => handleDraftCleared('chat')}
                  />
                </NewTaskQuickPanelFill>
              </QuickPanelProvider>
            </TabsContent>
            <TabsContent value="agent" forceMount className="data-[state=inactive]:hidden">
              <QuickPanelProvider>
                <NewTaskQuickPanelFill>
                  <AgentHomeComposer
                    agentId={agentId ?? ''}
                    sessionId={temporaryAgentSessionId}
                    // MEA: draftScopeKey={agentDraftScopeKey}；v2.1.4 已按临时 sessionId 隔离草稿。
                    sessionOverride={{
                      workspace: agentWorkspace,
                      workspaceId: agentWorkspaceId,
                      selectedMcpIds,
                      launchMcpId: connector?.id,
                      onDraftMcpChange: setDraftMcpIds
                    }}
                    resolvedAgent={agent}
                    resolvedModel={agentModel}
                    resolvedWorkspaceWarning={null}
                    sendMessage={handleAgentSend}
                    stop={async () => undefined}
                    onAgentChange={handleAgentChange}
                    onDraftModelSelect={handleDraftModelSelect}
                    agentChanging={agentLoading}
                    // MEA:new-task-composer-layout 固定内置智能体，不显示智能体选择框。
                    showAgentControl={false}
                    // MEA:new-task-composer-layout 模型靠近发送按钮，权限置于工作区之前。
                    modelControlInSendAccessory
                    toolShortcutsBeforeContextControls
                    workspaceId={agentWorkspaceId}
                    onWorkspaceChange={handleWorkspaceChange}
                    isStreaming={false}
                    canChangeModel={!savingAgentModel}
                    sendDisabled={
                      !agentId ||
                      savingAgentModel ||
                      launchLoading ||
                      launchUnavailable ||
                      agentModelLoading ||
                      !agentModel
                    }
                    launchOptions={skillLaunchChecked && !launchUnavailable && agentId ? skillLaunchOptions : undefined}
                    onDraftCleared={() => handleDraftCleared('agent')}
                  />
                </NewTaskQuickPanelFill>
              </QuickPanelProvider>
            </TabsContent>
          </Tabs>
        </div>
      </main>
    </div>
  )
}
