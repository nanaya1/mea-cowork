import { useNavigate, useSearch } from '@tanstack/react-router'
import { Boxes, MessageSquareText, X } from 'lucide-react'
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

import { ConfirmDialog, Skeleton, Tabs, TabsContent } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { NewTaskAddMenu } from '@renderer/components/composer/NewTaskAddMenu'
import type {
  ComposerToolLauncher,
  ComposerToolLauncherActionOptions
} from '@renderer/components/composer/toolLauncher'
import {
  type AgentComposerLaunchOptions,
  type AgentComposerSendOptions,
  AgentHomeComposer
} from '@renderer/components/composer/variants/AgentComposer'
import { agentSkillToComposerToken } from '@renderer/components/composer/variants/agentComposerTokens'
import { ChatPlacementComposer } from '@renderer/components/composer/variants/ChatComposer'
import { useMcpServerTrust } from '@renderer/components/mcp/useMcpServerTrust'
import { QuickPanelProvider, useQuickPanel } from '@renderer/components/QuickPanel'
import { CatalogAvatar } from '@renderer/components/resourceCatalog/CatalogCard'
import { EngineerHomeModule, type HomeEngineer } from '@renderer/components/workspace/EngineerHomeModule'
import {
  EngineerConnectionQueueDialog,
  type EngineerConnectionQueue,
  EngineerDetailDialog,
  EngineerRecruitDialog,
  type EngineerRecruitMode
} from '@renderer/components/workspace/EngineerRecruitDialogs'
import { openPersonalMemoryDialog } from '@renderer/components/workspace/PersonalMemoryDialogEventHost'
import { usePersistCache } from '@renderer/data/hooks/useCache'
import { useInvalidateCache, useMutation, useQuery } from '@renderer/data/hooks/useDataApi'
import { usePreference } from '@renderer/data/hooks/usePreference'
import { useAgent, useUpdateAgent } from '@renderer/hooks/agent/useAgent'
import { useUpdateSession } from '@renderer/hooks/agent/useSession'
import { useAgentMutationsById } from '@renderer/hooks/resourceCatalog'
import { useAgentSessionsSource, useAssistantTopicsSource } from '@renderer/hooks/resourceViewSources'
import { useCloseConversationTabs, useCurrentTabId } from '@renderer/hooks/tab'
import { useAgentSessionParts } from '@renderer/hooks/useAgentSessionParts'
import { useAssistant, useAssistants } from '@renderer/hooks/useAssistant'
import { useComposerFocusRequest } from '@renderer/hooks/useComposerFocusRequest'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useModelById } from '@renderer/hooks/useModel'
import { useOfficialEngineers } from '@renderer/hooks/useOfficialEngineers'
import { useProviders } from '@renderer/hooks/useProvider'
import { useInstalledSkills } from '@renderer/hooks/useSkills'
import { useTopicMessages } from '@renderer/hooks/useTopicMessages'
import { useTopicMessagesCache } from '@renderer/hooks/useTopicMessagesCache'
import { ipcApi } from '@renderer/ipc'
import { handOffAgentDraft } from '@renderer/services/agentDraftHandoff'
import { getStreamBlockedMessage } from '@renderer/services/aiTransport'
import { EVENT_NAMES, EventEmitter } from '@renderer/services/EventService'
import { openRoute } from '@renderer/services/mainWindowNavigation'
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
import type { UpdateMcpServerDto } from '@shared/data/api/schemas/mcpServers'
import { getSkillDescription, getSkillDisplayName } from '@shared/data/api/schemas/skills'
import type { McpServer } from '@shared/data/types/mcpServer'
import { isUniqueModelId, parseUniqueModelId, type Model, type UniqueModelId } from '@shared/data/types/model'
import type { EngineerDetail } from '@shared/data/types/officialEngineer'
import { isBlockedCherryProvider } from '@shared/utils/cherryServiceUrl'

function isBlockedDefaultModel(id: string): boolean {
  return isUniqueModelId(id) && isBlockedCherryProvider(parseUniqueModelId(id).providerId)
}

const logger = loggerService.withContext('NewTaskPage')

type EngineerAgentMetadata = {
  source: 'official' | 'local'
  enabled: boolean
  officialId?: number
}

function getEngineerAgentMetadata(agent: { configuration?: unknown } | undefined): EngineerAgentMetadata | undefined {
  if (!agent) return undefined
  const configuration = agent.configuration
  if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) return undefined
  const engineer = (configuration as Record<string, unknown>).engineer
  if (!engineer || typeof engineer !== 'object' || Array.isArray(engineer)) return undefined
  const value = engineer as Record<string, unknown>
  if (value.source !== 'official' && value.source !== 'local') return undefined
  return {
    source: value.source,
    enabled: value.enabled !== false,
    officialId: typeof value.officialId === 'number' ? value.officialId : undefined
  }
}

function getEngineerGuideQuestions(agent: { configuration?: unknown } | undefined): string[] {
  if (!agent) return []
  const configuration = agent.configuration
  if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) return []
  const engineer = (configuration as Record<string, unknown>).engineer
  if (!engineer || typeof engineer !== 'object' || Array.isArray(engineer)) return []
  const questions = (engineer as Record<string, unknown>).guideQuestions
  if (!Array.isArray(questions)) return []
  return questions
    .filter((question): question is string => typeof question === 'string' && question.trim().length > 0)
    .map((question) => question.trim())
    .slice(0, 3)
}

function getEngineerConnectorActionLabel(reason: string, t: ReturnType<typeof useTranslation>['t']): string {
  return reason === 'not_trusted'
    ? t('workspace.resources.engineerGoAuthorize', { defaultValue: '去授权' })
    : t('workspace.resources.engineerGoConnect', { defaultValue: '去连接' })
}

function getEngineerSkillActionLabel(reason: string, t: ReturnType<typeof useTranslation>['t']): string {
  return reason === 'not_installed'
    ? t('workspace.resources.engineerGoInstallSkill', { defaultValue: '去安装技能' })
    : t('workspace.resources.engineerGoEnableSkill', { defaultValue: '去开启技能' })
}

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
  const requestAgentComposerFocus = useComposerFocusRequest(
    taskMode === 'agent' ? buildAgentSessionTopicId(temporaryAgentSessionId) : null
  )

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
    isRefreshing: agentsRefreshing,
    refetch: refetchAgents
  } = useQuery('/agents', { query: { limit: AGENTS_MAX_LIMIT } })
  const isNewTaskInitializing = taskMode === 'agent' ? !agentsData || agentsLoading : !isAssistantListResolved
  const { data: recentAgentSessions } = useQuery('/agent-sessions', {
    query: { limit: 200, sortBy: 'lastActivityAt', sortOrder: 'desc' }
  })
  const engineerListQuery = useMemo(() => ({ sort: 'default' as const, page: 1, pageSize: 50 }), [])
  const engineerCatalog = useOfficialEngineers(engineerListQuery)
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
  const [engineerPreflightByAgentId, setEngineerPreflightByAgentId] = useState<Record<string, boolean>>({})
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
  const { refetch: refetchAllMcpServers } = useMcpServers()
  const { trigger: updateMcpServer } = useMutation('PATCH', '/mcp-servers/:id', { refresh: ['/mcp-servers'] })
  const trustServerIdRef = useRef<string | undefined>(undefined)
  const trustUpdatePromiseRef = useRef<Promise<unknown> | null>(null)
  const updateTrustedServer = useCallback(
    (body: UpdateMcpServerDto) => {
      const serverId = trustServerIdRef.current
      if (!serverId) return
      trustUpdatePromiseRef.current = updateMcpServer({ params: { id: serverId }, body })
    },
    [updateMcpServer]
  )
  const { ensureServerTrusted } = useMcpServerTrust(updateTrustedServer)
  const connector = mcpServers.find((server) => server.id === routeSearch.mcpServerId)
  const [draftMcpIds, setDraftMcpIds] = useState<string[] | undefined>()
  const selectedMcpIds = useMemo(() => {
    if (draftMcpIds) return draftMcpIds
    // MEA:task-mcp-selection Only engineers start with their bindings checked; the builtin
    // assistant starts empty so an untouched send carries no MCP.
    const bound = getEngineerAgentMetadata(agent) ? (agent?.mcps ?? []) : []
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
    const requestedAgentId = routeSearch.agentId
    const requestedAgent = requestedAgentId
      ? agentsData.items.find((candidate) => candidate.id === requestedAgentId)
      : undefined
    const requestedMetadata = getEngineerAgentMetadata(requestedAgent)
    if (requestedAgent && requestedMetadata && engineerPreflightByAgentId[requestedAgent.id] === undefined) return
    agentSelectionInitializedRef.current = true
    const requestedAgentCanRun = requestedAgent
      ? !requestedMetadata || engineerPreflightByAgentId[requestedAgent.id] === true
      : false
    setAgentId(requestedAgentCanRun && requestedAgentId ? requestedAgentId : defaultAgentId)
  }, [agentsData, agentsLoading, agentsRefreshing, defaultAgentId, engineerPreflightByAgentId, routeSearch.agentId])
  const routedEngineerFocusRef = useRef<string | null>(null)
  const routedEngineerQuestionRef = useRef<string | null>(null)
  useEffect(() => {
    const requestedAgentId = routeSearch.agentId
    if (!requestedAgentId || agentId !== requestedAgentId || routedEngineerFocusRef.current === requestedAgentId) return
    routedEngineerFocusRef.current = requestedAgentId
    requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
  }, [agentId, requestAgentComposerFocus, routeSearch.agentId, temporaryAgentSessionId])
  useEffect(() => {
    const requestedAgentId = routeSearch.agentId
    const question = routeSearch.guideQuestion?.trim()
    if (!requestedAgentId || agentId !== requestedAgentId || !question) return
    const questionKey = `${requestedAgentId}:${question}`
    if (routedEngineerQuestionRef.current === questionKey) return
    routedEngineerQuestionRef.current = questionKey
    handOffAgentDraft(temporaryAgentSessionId, {
      text: question,
      tokens: [],
      files: [],
      knowledgeBaseIds: [],
      prepend: true
    })
  }, [agentId, routeSearch.agentId, routeSearch.guideQuestion, temporaryAgentSessionId])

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
        const engineerMetadata = getEngineerAgentMetadata(agent)
        if (engineerMetadata) {
          const result = await engineerCatalog.preflight(agentId, selectedMcpIds)
          if (!result.canRun) {
            const blockedConnector = result.blockedBy.find((item) => item.kind === 'mcp')
            if (blockedConnector) {
              toast.error({
                title: blockedConnector.message || blockedConnector.reason,
                action: {
                  label: getEngineerConnectorActionLabel(blockedConnector.reason, t),
                  onClick: () =>
                    openRoute('/app/skills-connectors', {
                      tab: 'connector',
                      ...(blockedConnector.localResourceId ? { serverId: blockedConnector.localResourceId } : {})
                    })
                }
              })
            } else {
              const blockedSkill = result.blockedBy.find((item) => item.kind === 'skill')
              toast.error({
                title: result.blockedBy.map((item) => item.message || item.reason).join('；'),
                action: {
                  label: blockedSkill
                    ? getEngineerSkillActionLabel(blockedSkill.reason, t)
                    : t('workspace.resources.engineerReplace', { defaultValue: '更换工程师' }),
                  onClick: () =>
                    openRoute('/app/skills-connectors', {
                      tab: blockedSkill ? 'skill' : 'engineer'
                    })
                }
              })
            }
            agentInFlightRef.current = false
            return false
          }
          setEngineerPreflightByAgentId((current) => ({ ...current, [agentId]: true }))
        }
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
      engineerCatalog,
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

  const engineerAgents = useMemo(
    () =>
      (agentsData?.items ?? [])
        .map((candidate) => {
          const metadata = getEngineerAgentMetadata(candidate)
          return metadata ? { agent: candidate, metadata } : undefined
        })
        .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate)),
    [agentsData?.items]
  )
  const preflightEngineer = engineerCatalog.preflight
  useEffect(() => {
    let cancelled = false
    const candidates = engineerAgents.map(({ agent }) => agent.id)
    if (candidates.length === 0) {
      setEngineerPreflightByAgentId({})
      return
    }

    setEngineerPreflightByAgentId({})
    void Promise.all(
      candidates.map(async (agentId) => {
        try {
          const result = await preflightEngineer(agentId)
          return [agentId, result.canRun] as const
        } catch {
          return [agentId, false] as const
        }
      })
    ).then((results) => {
      if (!cancelled) setEngineerPreflightByAgentId(Object.fromEntries(results))
    })

    return () => {
      cancelled = true
    }
  }, [engineerAgents, preflightEngineer])
  const engineerAgentsById = useMemo(
    () => new Map(engineerAgents.map(({ agent }) => [agent.id, agent])),
    [engineerAgents]
  )
  const engineerProfilesByOfficialId = useMemo(
    () => new Map(engineerCatalog.profiles.map((profile) => [profile.officialId, profile])),
    [engineerCatalog.profiles]
  )
  const selectableEngineerAgents = useMemo(
    () =>
      engineerAgents.filter(({ agent, metadata }) => {
        if (!metadata.enabled || engineerPreflightByAgentId[agent.id] !== true) return false
        if (metadata.source === 'local') return true
        const profile = engineerCatalog.profiles.find((candidate) => candidate.agentId === agent.id)
        return Boolean(profile && !profile.removed && profile.isEnabled)
      }),
    [engineerAgents, engineerCatalog.profiles, engineerPreflightByAgentId]
  )
  const selectedEngineerAgent = useMemo(
    () => selectableEngineerAgents.find(({ agent: candidate }) => candidate.id === agentId)?.agent,
    [agentId, selectableEngineerAgents]
  )
  const selectedEngineerIsEngineer = Boolean(agentId && engineerAgentsById.has(agentId))
  useEffect(() => {
    if (!agentId || !engineerAgentsById.has(agentId)) return
    if (engineerPreflightByAgentId[agentId] === false) handleAgentChange(defaultAgentId)
  }, [agentId, defaultAgentId, engineerAgentsById, engineerPreflightByAgentId, handleAgentChange])
  const hasRecruitedEngineer = useMemo(
    () =>
      engineerAgents.some(({ agent, metadata }) => {
        if (!metadata.enabled || engineerPreflightByAgentId[agent.id] !== true) return false
        if (metadata.source === 'local') return true
        const profile = engineerCatalog.profiles.find((candidate) => candidate.agentId === agent.id)
        return Boolean(profile && !profile.removed && profile.isEnabled)
      }),
    [engineerAgents, engineerCatalog.profiles, engineerPreflightByAgentId]
  )
  // 原型按当前至少一个已开启且可用的工程师切换首页模块。
  const homeEngineerMode = hasRecruitedEngineer ? 'common' : 'recommended'
  const homeEngineers = useMemo<HomeEngineer[]>(() => {
    if (homeEngineerMode === 'recommended') {
      return engineerCatalog.items.slice(0, 3).map((item) => {
        const profile = engineerProfilesByOfficialId.get(item.id)
        return {
          key: `official:${item.id}`,
          name: item.name,
          description: item.description,
          version: profile?.currentVersion ?? item.version,
          updatedAt: item.publishedAt ?? undefined,
          recruitCount: item.recruitCount,
          avatarKey: item.avatarKey ?? String(item.id),
          officialId: item.id,
          agentId: profile?.removed ? undefined : profile?.agentId,
          isEnabled: profile?.isEnabled ?? false,
          isAvailable: profile?.agentId ? engineerPreflightByAgentId[profile.agentId] !== false : true
        }
      })
    }

    const commonOfficial = engineerAgents
      .filter(
        ({ agent, metadata }) =>
          metadata.source === 'official' && metadata.enabled && engineerPreflightByAgentId[agent.id] === true
      )
      .map(({ agent, metadata }) => {
        const item = metadata.officialId
          ? engineerCatalog.items.find((candidate) => candidate.id === metadata.officialId)
          : undefined
        const profile = engineerCatalog.profiles.find((candidate) => candidate.agentId === agent.id)
        return {
          key: `official:${metadata.officialId ?? agent.id}`,
          name: item?.name ?? agent.name,
          description: item?.description ?? agent.description,
          version: profile?.currentVersion,
          updatedAt: item?.publishedAt ?? undefined,
          recruitCount: item?.recruitCount,
          avatarKey: item?.avatarKey ?? String(metadata.officialId ?? agent.id),
          officialId: metadata.officialId,
          agentId: agent.id,
          createdAt: agent.createdAt,
          isEnabled: true
        }
      })
    const commonLocal = engineerAgents
      .filter(
        ({ agent, metadata }) =>
          metadata.source === 'local' && metadata.enabled && engineerPreflightByAgentId[agent.id] === true
      )
      .map(({ agent }) => ({
        key: `local:${agent.id}`,
        name: agent.name,
        description: agent.description,
        avatarKey: agent.id,
        agentId: agent.id,
        createdAt: agent.createdAt,
        updatedAt: agent.updatedAt,
        isEnabled: true
      }))
    const recentRank = new Map<string, number>()
    for (const [index, session] of (recentAgentSessions?.items ?? []).entries()) {
      if (session.agentId && !recentRank.has(session.agentId)) recentRank.set(session.agentId, index)
    }
    return [...commonOfficial, ...commonLocal]
      .sort((left, right) => {
        const leftRank = left.agentId ? recentRank.get(left.agentId) : undefined
        const rightRank = right.agentId ? recentRank.get(right.agentId) : undefined
        if (leftRank !== undefined || rightRank !== undefined) {
          return (leftRank ?? Number.MAX_SAFE_INTEGER) - (rightRank ?? Number.MAX_SAFE_INTEGER)
        }
        return (right.createdAt ?? right.updatedAt ?? '').localeCompare(left.createdAt ?? left.updatedAt ?? '')
      })
      .slice(0, 3)
  }, [
    engineerAgents,
    engineerCatalog.items,
    engineerCatalog.profiles,
    engineerPreflightByAgentId,
    engineerProfilesByOfficialId,
    homeEngineerMode,
    recentAgentSessions?.items
  ])
  const [homeEngineerBusyKey, setHomeEngineerBusyKey] = useState<string | null>(null)
  const [homeDetailTarget, setHomeDetailTarget] = useState<EngineerDetail | null>(null)
  const [homeDetailBusy, setHomeDetailBusy] = useState(false)
  const [homeRemovePending, setHomeRemovePending] = useState(false)
  const [homeRecruitTarget, setHomeRecruitTarget] = useState<EngineerDetail | null>(null)
  const [homeRecruitQuestion, setHomeRecruitQuestion] = useState<string | null>(null)
  const [homeRecruitBusy, setHomeRecruitBusy] = useState(false)
  const [homeConnectQueue, setHomeConnectQueue] = useState<EngineerConnectionQueue | null>(null)
  const [homeConnectBusy, setHomeConnectBusy] = useState(false)
  const [homeConnectError, setHomeConnectError] = useState<string | null>(null)
  const engineerGuideQuestions = useMemo(
    () => (getEngineerAgentMetadata(agent)?.source ? getEngineerGuideQuestions(agent) : []),
    [agent]
  )
  const showHomeEngineerModule =
    !selectedEngineerAgent && !launchSkillId && !routeSearch.mcpServerId && !draftMcpIds?.length

  useEffect(() => {
    return EventEmitter.on(EVENT_NAMES.ENGINEERS_CHANGED, () => {
      void refetchAgents()
    })
  }, [refetchAgents])

  const activateHomeEngineer = useCallback(
    async (engineer: HomeEngineer) => {
      if (homeEngineerBusyKey === engineer.key) return
      if (engineer.agentId) {
        const metadata = getEngineerAgentMetadata(engineerAgentsById.get(engineer.agentId) ?? {})
        if (!engineer.isEnabled && (metadata?.source === 'official' || engineer.officialId)) {
          setHomeEngineerBusyKey(engineer.key)
          try {
            await engineerCatalog.toggle(engineer.agentId, true)
            await refetchAgents()
            handleAgentChange(engineer.agentId)
            requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
          } catch (cause) {
            toast.error(cause instanceof Error ? cause.message : String(cause))
          } finally {
            setHomeEngineerBusyKey(null)
          }
          return
        }
        handleAgentChange(engineer.agentId)
        requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
        return
      }
      if (!engineer.officialId) return
      const item = engineerCatalog.items.find((candidate) => candidate.id === engineer.officialId)
      if (!item) return
      setHomeEngineerBusyKey(engineer.key)
      try {
        const detail = await engineerCatalog.detail(item.id)
        setHomeRecruitQuestion(null)
        setHomeRecruitTarget(detail)
      } catch (cause) {
        toast.error(cause instanceof Error ? cause.message : String(cause))
      } finally {
        setHomeEngineerBusyKey(null)
      }
    },
    [
      engineerAgentsById,
      engineerCatalog,
      handleAgentChange,
      homeEngineerBusyKey,
      refetchAgents,
      requestAgentComposerFocus,
      temporaryAgentSessionId
    ]
  )
  const openHomeEngineerDetail = useCallback(
    async (engineer: HomeEngineer) => {
      if (homeEngineerBusyKey === engineer.key) return
      if (!engineer.officialId) {
        if (engineer.agentId) {
          handleAgentChange(engineer.agentId)
          requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
        }
        return
      }
      const item = engineerCatalog.items.find((candidate) => candidate.id === engineer.officialId)
      if (!item) return
      setHomeEngineerBusyKey(engineer.key)
      try {
        const detail = await engineerCatalog.detail(item.id)
        setHomeDetailTarget(detail)
      } catch (cause) {
        toast.error(cause instanceof Error ? cause.message : String(cause))
      } finally {
        setHomeEngineerBusyKey(null)
      }
    },
    [engineerCatalog, handleAgentChange, homeEngineerBusyKey, requestAgentComposerFocus, temporaryAgentSessionId]
  )

  const startHomeConnectorQueue = async (
    detail: EngineerDetail,
    agentId: string,
    reason: EngineerConnectionQueue['reason'] = 'recruit',
    question?: string
  ) => {
    const installed = await refetchAllMcpServers()
    const connectorReferences = new Set(
      detail.connectors
        .filter((connectorItem) => connectorItem.status === 'active' && connectorItem.enabled === 1)
        .map((connectorItem) => `cowork-engineer:mcp:${detail.id}:${connectorItem.slug}:${connectorItem.version}`)
    )
    const servers = (installed?.items ?? []).filter(
      (candidate: McpServer) =>
        candidate.reference &&
        connectorReferences.has(candidate.reference) &&
        (!candidate.isActive || candidate.isTrusted !== true)
    )
    if (servers.length === 0) {
      if (reason === 'update') {
        toast.success(t('workspace.resources.engineerConnectorUpdated', { defaultValue: '工程师连接器已更新' }))
        return
      }
      handleAgentChange(agentId)
      requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
      if (question) fillEngineerGuideQuestion(question)
      return
    }
    setHomeConnectError(null)
    setHomeConnectQueue({ agentId, servers, index: 0, reason, question })
  }

  const finishHomeConnectorQueue = () => {
    if (!homeConnectQueue) return
    const { agentId, reason = 'recruit', question } = homeConnectQueue
    setHomeConnectQueue(null)
    setHomeConnectError(null)
    if (reason === 'update') {
      toast.success(t('workspace.resources.engineerConnectorUpdated', { defaultValue: '工程师连接器已更新' }))
      return
    }
    handleAgentChange(agentId)
    requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
    if (question) fillEngineerGuideQuestion(question)
  }

  const connectHomeCurrentConnector = async () => {
    const current = homeConnectQueue?.servers[homeConnectQueue.index]
    if (!homeConnectQueue || !current || homeConnectBusy) return
    setHomeConnectBusy(true)
    setHomeConnectError(null)
    try {
      trustUpdatePromiseRef.current = null
      trustServerIdRef.current = current.id
      let trustedServer: McpServer | null
      try {
        trustedServer = await ensureServerTrusted(current)
      } finally {
        trustServerIdRef.current = undefined
      }
      if (!trustedServer) return
      const trustUpdate = trustUpdatePromiseRef.current
      if (trustUpdate) await Promise.resolve(trustUpdate)
      await updateMcpServer({
        params: { id: current.id },
        body: { isActive: true }
      })
      toast.info(
        t('workspace.resources.engineerBrowserAuthorizationOpened', {
          defaultValue: '已打开浏览器授权页面，请在浏览器中完成授权。'
        })
      )
      await ipcApi.request('mcp.server.get_version', { serverId: current.id, connect: true })
      await ipcApi.request('mcp.server.refresh_tools', { serverId: current.id })
      if (homeConnectQueue.index + 1 >= homeConnectQueue.servers.length) {
        finishHomeConnectorQueue()
      } else {
        setHomeConnectQueue((queue) => (queue ? { ...queue, index: queue.index + 1 } : queue))
      }
    } catch (cause) {
      setHomeConnectError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setHomeConnectBusy(false)
    }
  }

  const skipHomeCurrentConnector = async () => {
    const current = homeConnectQueue?.servers[homeConnectQueue.index]
    if (!homeConnectQueue || !current || homeConnectBusy) return
    setHomeConnectBusy(true)
    try {
      if (homeConnectQueue.index + 1 >= homeConnectQueue.servers.length) {
        finishHomeConnectorQueue()
      } else {
        setHomeConnectError(null)
        setHomeConnectQueue((queue) => (queue ? { ...queue, index: queue.index + 1 } : queue))
      }
    } finally {
      setHomeConnectBusy(false)
    }
  }

  const closeHomeConnectorQueue = () => {
    setHomeConnectQueue(null)
    setHomeConnectError(null)
  }

  const confirmHomeRecruit = async (mode: EngineerRecruitMode) => {
    if (!homeRecruitTarget || homeRecruitBusy) return
    const detail = homeRecruitTarget
    const question = homeRecruitQuestion ?? undefined
    setHomeRecruitBusy(true)
    try {
      await engineerCatalog.recruit(detail)
      const profiles = await ipcApi.request('enterprise.engineers.mine')
      const recruited = profiles.find((profile) => profile.officialId === detail.id && !profile.removed)
      await refetchAgents()
      if (!recruited) throw new Error(t('workspace.resources.engineerRecruitFailed'))
      setHomeRecruitTarget(null)
      setHomeRecruitQuestion(null)
      toast.success(t('workspace.resources.engineerRecruited'))
      if (question) {
        if (mode === 'connect') {
          await startHomeConnectorQueue(detail, recruited.agentId, 'recruit', question)
        } else {
          handleAgentChange(recruited.agentId)
          requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
          fillEngineerGuideQuestion(question)
        }
      } else if (mode === 'connect') {
        await startHomeConnectorQueue(detail, recruited.agentId)
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setHomeRecruitBusy(false)
    }
  }
  const fillEngineerGuideQuestion = useCallback(
    (question: string) => {
      handOffAgentDraft(temporaryAgentSessionId, {
        text: question,
        tokens: [],
        files: [],
        knowledgeBaseIds: [],
        prepend: true
      })
    },
    [temporaryAgentSessionId]
  )
  const engineerToolLaunchers = useMemo<ComposerToolLauncher[]>(() => {
    if (selectableEngineerAgents.length === 0) return []
    const submenu = selectableEngineerAgents.map(({ agent: candidate }) => ({
      id: `engineer:${candidate.id}`,
      kind: 'command' as const,
      sources: ['popover', 'root-panel'] as const,
      label: candidate.name,
      description: candidate.description,
      icon: (
        <CatalogAvatar
          name={candidate.name}
          colorKey={candidate.id}
          iconUrl={candidate.avatarSrc}
          className="size-5 rounded-md"
        />
      ),
      active: candidate.id === agentId,
      action: ({ quickPanel }: ComposerToolLauncherActionOptions) => {
        handleAgentChange(candidate.id)
        quickPanel.close('engineer_selected')
      }
    }))
    return [
      {
        id: 'engineers',
        kind: 'panel',
        sources: ['popover', 'root-panel'],
        label: t('workspace.resources.engineerSelect'),
        searchAliases: ['工程师', 'engineer'],
        description: t('workspace.resources.engineerSelectDescription'),
        icon: <Boxes className="size-4" />,
        submenu
      }
    ]
  }, [agentId, handleAgentChange, selectableEngineerAgents, t])
  const engineerSelectionControl = selectedEngineerAgent ? (
    <div className="order-last flex h-[34px] min-h-[34px] max-w-[min(480px,65%)] min-w-0 shrink items-center gap-1.5 rounded-[10px] border-0 bg-transparent px-1">
      <CatalogAvatar
        name={selectedEngineerAgent.name}
        colorKey={selectedEngineerAgent.id}
        iconUrl={selectedEngineerAgent.avatarSrc}
        className="size-[23px] rounded-[7px] text-[11px]"
      />
      <span className="min-w-0 truncate font-medium text-[13px] text-foreground">{selectedEngineerAgent.name}</span>
      <button
        type="button"
        className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t('workspace.resources.engineerRemoveSelected')}
        onClick={() => handleAgentChange(defaultAgentId)}>
        <X className="size-3.5" />
      </button>
    </div>
  ) : null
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
  const newTaskScrollRef = useRef<HTMLDivElement>(null)
  const homeDetailProfile = homeDetailTarget ? engineerProfilesByOfficialId.get(homeDetailTarget.id) : undefined
  const handleHomeDetailRecruit = (question?: string) => {
    if (!homeDetailTarget) return
    setHomeRecruitQuestion(question ?? null)
    setHomeDetailTarget(null)
    setHomeRecruitTarget(homeDetailTarget)
  }
  const handleHomeDetailUse = () => {
    if (!homeDetailProfile || homeDetailProfile.removed) return
    setHomeDetailTarget(null)
    handleAgentChange(homeDetailProfile.agentId)
    requestAgentComposerFocus(buildAgentSessionTopicId(temporaryAgentSessionId))
  }
  const handleHomeDetailManageMemory = () => {
    if (!homeDetailProfile || homeDetailProfile.removed) return
    setHomeDetailTarget(null)
    openPersonalMemoryDialog(homeDetailProfile.agentId)
  }
  const handleHomeDetailRemove = () => {
    if (!homeDetailProfile || homeDetailProfile.removed || homeDetailBusy) return
    setHomeRemovePending(true)
  }
  const confirmHomeDetailRemove = async () => {
    if (!homeDetailProfile || homeDetailProfile.removed || homeDetailBusy) return
    setHomeDetailBusy(true)
    try {
      await engineerCatalog.remove(homeDetailProfile.agentId)
      await refetchAgents()
      setHomeRemovePending(false)
      setHomeDetailTarget(null)
      toast.success(t('workspace.resources.engineerRemoved'))
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setHomeDetailBusy(false)
    }
  }
  const handleHomeDetailToggle = async (isEnabled: boolean) => {
    if (!homeDetailProfile || homeDetailProfile.removed || homeDetailBusy) return
    setHomeDetailBusy(true)
    try {
      await engineerCatalog.toggle(homeDetailProfile.agentId, isEnabled)
      await refetchAgents()
      toast.success(t('workspace.resources.engineerStatusUpdated'))
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setHomeDetailBusy(false)
    }
  }
  const handleHomeDetailUpdate = async () => {
    if (
      !homeDetailTarget ||
      !homeDetailProfile ||
      homeDetailProfile.removed ||
      !homeDetailProfile.updateAvailable ||
      !homeDetailProfile.currentContentHash ||
      !homeDetailTarget.contentHash ||
      homeDetailBusy
    )
      return
    setHomeDetailBusy(true)
    try {
      await engineerCatalog.update({
        id: homeDetailTarget.id,
        version: homeDetailProfile.currentVersion,
        contentHash: homeDetailProfile.currentContentHash,
        targetVersion: homeDetailTarget.version,
        targetContentHash: homeDetailTarget.contentHash
      })
      toast.success(t('workspace.resources.engineerUpdated'))
      const detail = homeDetailTarget
      const agentId = homeDetailProfile.agentId
      setHomeDetailTarget(null)
      await refetchAgents()
      await startHomeConnectorQueue(detail, agentId, 'update')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setHomeDetailBusy(false)
    }
  }

  // The composer intentionally takes focus when the page opens. Because this page is also
  // vertically scrollable once the engineer cards are rendered, the browser can scroll the
  // focused composer into view and leave the heading clipped above the viewport. Restore the
  // home page to its top after the initial composer focus handoff and whenever the mode changes.
  useEffect(() => {
    const scrollContainer = newTaskScrollRef.current
    if (!scrollContainer) return
    scrollContainer.scrollTop = 0
  }, [taskMode])

  return (
    <div ref={newTaskScrollRef} className="flex h-full min-h-0 flex-col overflow-y-auto bg-background">
      {/* <header className="flex h-(--navbar-height) shrink-0 items-center border-border-subtle border-b px-5">
        <h1 className="font-medium text-sm">{t('workspace.newTask.title')}</h1>
      </header> */}
      <main data-composer-dock-layer="" className="flex min-h-[520px] flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-[800px]">
          <div className="h-[60px] text-center">
            {selectedEngineerAgent ? (
              <>
                <h2 className="break-words font-semibold text-2xl tracking-tight">
                  {t('workspace.newTask.engineerHeading', { engineer: selectedEngineerAgent.name })}
                </h2>
                <p className="mt-1 text-muted-foreground text-sm">
                  {t(
                    engineerGuideQuestions.length > 0
                      ? 'workspace.newTask.engineerSubheading'
                      : 'workspace.newTask.engineerSubheadingNoGuide',
                    { engineer: selectedEngineerAgent.name }
                  )}
                </p>
              </>
            ) : (
              <h2 className="font-semibold text-2xl tracking-tight">{t('workspace.newTask.heading')}</h2>
            )}
          </div>
          {isNewTaskInitializing ? (
            <div className="mt-6 space-y-4" role="status" aria-label={t('common.loading')}>
              <Skeleton className="h-32 w-full rounded-xl" />
              <div className="flex items-center justify-center gap-2 text-muted-foreground text-sm">
                <span className="size-2 animate-pulse rounded-full bg-primary" />
                {t('common.loading')}
              </div>
            </div>
          ) : (
            <Tabs
              value={taskMode}
              onValueChange={(value) => setTaskMode(value as TaskMode)}
              className="mt-6 gap-0 [&_[data-ui~='part:composer-input']]:min-h-[clamp(92px,11vh,114px)]!">
              <TabsContent value="chat" className="mt-4 data-[state=inactive]:hidden">
                <QuickPanelProvider>
                  <NewTaskQuickPanelFill>
                    <div className="-mx-6 [&_[data-composer-tool-menu]]:hidden [&_[data-composer-left-controls]]:overflow-visible [&_[data-composer-toolbar]]:overflow-visible">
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
                        leadingControl={({ inputAdapter, unifiedPanelControl }) => (
                          <NewTaskAddMenu inputAdapter={inputAdapter} unifiedPanelControl={unifiedPanelControl} />
                        )}
                        onSend={handleChatSend}
                        onDraftCleared={() => handleDraftCleared('chat')}
                      />
                    </div>
                  </NewTaskQuickPanelFill>
                </QuickPanelProvider>
              </TabsContent>
              <TabsContent value="agent" className="@container/home min-w-0 data-[state=inactive]:hidden">
                <QuickPanelProvider>
                  <NewTaskQuickPanelFill>
                    <div className="-mx-6 [&_[data-composer-tool-menu]]:hidden [&_[data-composer-left-controls]]:overflow-visible [&_[data-composer-toolbar]]:overflow-visible">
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
                        placeholder={selectedEngineerAgent ? engineerGuideQuestions[0] : undefined}
                        sendMessage={handleAgentSend}
                        stop={async () => undefined}
                        onAgentChange={handleAgentChange}
                        leadingControl={({ inputAdapter, unifiedPanelControl }) => (
                          <>
                            <NewTaskAddMenu
                              inputAdapter={inputAdapter}
                              unifiedPanelControl={unifiedPanelControl}
                              engineerLauncherId="engineers"
                            />
                            {engineerSelectionControl}
                          </>
                        )}
                        additionalToolLaunchers={engineerToolLaunchers}
                        onDraftModelSelect={handleDraftModelSelect}
                        agentChanging={agentLoading}
                        // MEA:new-task-composer-layout 固定内置智能体，不显示智能体选择框。
                        showAgentControl={false}
                        // MEA:new-task-composer-layout 模型靠近发送按钮，权限置于工作区之前。
                        modelControlInSendAccessory
                        toolShortcutsBeforeContextControls
                        hideSkillsAndMcpToolbar
                        workspaceId={agentWorkspaceId}
                        onWorkspaceChange={handleWorkspaceChange}
                        isStreaming={false}
                        canChangeModel={!savingAgentModel}
                        sendDisabled={
                          !agentId ||
                          (selectedEngineerIsEngineer && (!agentId || engineerPreflightByAgentId[agentId] !== true)) ||
                          savingAgentModel ||
                          launchLoading ||
                          launchUnavailable ||
                          agentModelLoading ||
                          !agentModel
                        }
                        launchOptions={
                          skillLaunchChecked && !launchUnavailable && agentId ? skillLaunchOptions : undefined
                        }
                        onDraftCleared={() => handleDraftCleared('agent')}
                      />
                    </div>
                  </NewTaskQuickPanelFill>
                  {engineerGuideQuestions.length > 0 ? (
                    <div
                      className="mt-[-8px] flex w-full flex-wrap items-center gap-2"
                      aria-label={t('workspace.resources.engineerGuideQuestions')}>
                      <span className="mr-0.5 text-muted-foreground text-xs">
                        {t('workspace.resources.engineerGuideQuestions')}：
                      </span>
                      {engineerGuideQuestions.map((question) => (
                        <button
                          key={question}
                          type="button"
                          className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border-subtle bg-background px-3 py-1.5 text-muted-foreground text-xs leading-[1.35] transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                          onClick={() => fillEngineerGuideQuestion(question)}>
                          <MessageSquareText className="size-3.5 shrink-0 text-primary" />
                          {question}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {showHomeEngineerModule ? (
                    <EngineerHomeModule
                      mode={homeEngineerMode}
                      engineers={homeEngineers}
                      loading={engineerCatalog.loading && engineerCatalog.items.length === 0}
                      busyKey={homeEngineerBusyKey}
                      onActivate={(engineer) => void activateHomeEngineer(engineer)}
                      onOpenDetail={(engineer) => void openHomeEngineerDetail(engineer)}
                      onBrowseAll={() => openRoute('/app/skills-connectors', { tab: 'engineer' })}
                    />
                  ) : null}
                  <EngineerDetailDialog
                    open={Boolean(homeDetailTarget)}
                    detail={homeDetailTarget}
                    recruited={Boolean(homeDetailProfile && !homeDetailProfile.removed)}
                    enabled={homeDetailProfile?.isEnabled ?? true}
                    updateAvailable={Boolean(homeDetailProfile?.updateAvailable)}
                    currentVersion={homeDetailProfile?.currentVersion}
                    latestVersion={homeDetailProfile?.latestVersion ?? homeDetailTarget?.version}
                    busy={homeDetailBusy}
                    onOpenChange={(open) => !open && setHomeDetailTarget(null)}
                    onRecruit={handleHomeDetailRecruit}
                    onUse={handleHomeDetailUse}
                    onToggle={(enabled) => void handleHomeDetailToggle(enabled)}
                    onUpdate={() => void handleHomeDetailUpdate()}
                    onManageMemory={handleHomeDetailManageMemory}
                    onRemove={handleHomeDetailRemove}
                    onGuideAction={(question) => {
                      if (homeDetailProfile && !homeDetailProfile.removed) {
                        if (!homeDetailProfile.isEnabled) return
                        handleHomeDetailUse()
                        fillEngineerGuideQuestion(question)
                      } else {
                        handleHomeDetailRecruit(question)
                      }
                    }}
                  />
                  <ConfirmDialog
                    open={homeRemovePending}
                    onOpenChange={(open) => !open && !homeDetailBusy && setHomeRemovePending(false)}
                    title={t('workspace.resources.engineerRemoveConfirmTitle')}
                    description={t('workspace.resources.engineerRemoveConfirmDescription')}
                    confirmText={t('workspace.resources.engineerRemoveConfirm')}
                    cancelText={t('common.cancel')}
                    destructive
                    onConfirm={() => void confirmHomeDetailRemove()}
                  />
                  <EngineerRecruitDialog
                    open={Boolean(homeRecruitTarget)}
                    detail={homeRecruitTarget}
                    question={homeRecruitQuestion ?? undefined}
                    busy={homeRecruitBusy}
                    onOpenChange={(open) => {
                      if (!open && !homeRecruitBusy) {
                        setHomeRecruitTarget(null)
                        setHomeRecruitQuestion(null)
                      }
                    }}
                    onConfirm={(mode) => void confirmHomeRecruit(mode)}
                  />
                  <EngineerConnectionQueueDialog
                    queue={homeConnectQueue}
                    busy={homeConnectBusy}
                    error={homeConnectError}
                    onOpenChange={(open) => !open && !homeConnectBusy && closeHomeConnectorQueue()}
                    onConnect={() => void connectHomeCurrentConnector()}
                    onSkip={() => void skipHomeCurrentConnector()}
                  />
                </QuickPanelProvider>
              </TabsContent>
            </Tabs>
          )}
        </div>
      </main>
    </div>
  )
}
