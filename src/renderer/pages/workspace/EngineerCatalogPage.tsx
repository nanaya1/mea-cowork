import { useNavigate } from '@tanstack/react-router'
import { ChevronRight, Clock3, FileText, HardDrive, RefreshCw, UsersRound } from 'lucide-react'
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  SegmentedControl,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@cherrystudio/ui'
import { useMutation } from '@data/hooks/useDataApi'
import { loggerService } from '@logger'
import engineerMarketTeamImage from '@renderer/assets/images/engineer-market-team.webp'
import { useMcpServerTrust } from '@renderer/components/mcp/useMcpServerTrust'
import { CatalogAvatar, catalogCardClass } from '@renderer/components/resourceCatalog/CatalogCard'
import {
  CatalogAddButton,
  CatalogHeaderContext,
  CatalogHeaderSearch,
  catalogSecondaryListClass,
  secondaryTabClassName
} from '@renderer/components/resourceCatalog/CatalogHeaderControls'
import {
  getMcpConnectorStatusLabel,
  type McpRuntimeStatusState
} from '@renderer/components/resourceCatalog/dialogs/components/mcpCapabilityMetadata'
import { EngineerAvatar } from '@renderer/components/workspace/EngineerAvatar'
import {
  EngineerLocalFormDialog,
  type EngineerLocalFormInitialValues,
  type EngineerLocalFormValues
} from '@renderer/components/workspace/EngineerLocalFormDialog'
import {
  EngineerConnectionQueueDialog,
  type EngineerConnectionQueue,
  EngineerDetailDialog,
  EngineerRecruitDialog,
  type EngineerRecruitConnectorPreparation,
  type EngineerRecruitMode,
  type EngineerRecruitSkillPreparation
} from '@renderer/components/workspace/EngineerRecruitDialogs'
import {
  EngineerResourceDetailDialog,
  type EngineerConnectorLocalState,
  type EngineerResourceDetailTarget
} from '@renderer/components/workspace/EngineerResourceDetailDialog'
import { openPersonalMemoryDialog } from '@renderer/components/workspace/PersonalMemoryDialogEventHost'
import { useAgents, useUpdateAgent } from '@renderer/hooks/agent/useAgent'
import { useAgentMutations } from '@renderer/hooks/resourceCatalog'
import { useMcpRuntimeStatusMap } from '@renderer/hooks/useMcpRuntimeStatus'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useOfficialEngineers } from '@renderer/hooks/useOfficialEngineers'
import { useInstalledSkills } from '@renderer/hooks/useSkills'
import { ipcApi } from '@renderer/ipc'
import { EVENT_NAMES, EventEmitter } from '@renderer/services/EventService'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { toast } from '@renderer/services/toast'
import { buildCreateAgentCommand } from '@shared/ai/agentCreateCommand'
import type { AgentEntity } from '@shared/data/api/schemas/agents'
import type { UpdateMcpServerDto } from '@shared/data/api/schemas/mcpServers'
import { getSkillDisplayName } from '@shared/data/api/schemas/skills'
import type { McpServer } from '@shared/data/types/mcpServer'
import type {
  EngineerCard,
  EngineerDetail,
  EngineerPreflightResult,
  EngineerSkill
} from '@shared/data/types/officialEngineer'
import { isRuntimeBuiltinSkill } from '@shared/utils/skill'

import { connectEngineerConnector } from './engineerConnectorConnection'

const mineFilterLabels = {
  all: 'workspace.resources.engineerMineAll',
  recruited: 'workspace.resources.engineerMineRecruited',
  created: 'workspace.resources.engineerMineCreated'
} as const

const updateBadgeClassName =
  'border-success-border bg-success-subtle px-1.5 py-px text-[11px] text-success-subtle-foreground'
const updateButtonClassName = 'h-7 px-1.5 text-warning-foreground hover:bg-warning-subtle hover:text-warning-foreground'
const engineerCardClassName = `${catalogCardClass} p-5`
const logger = loggerService.withContext('EngineerCatalogPage')

function matchesEngineerConnector(
  reference: string | null | undefined,
  engineerId: number,
  connector: EngineerDetail['connectors'][number]
) {
  return Boolean(
    reference &&
    (((reference.startsWith('cowork-engineer:mcp:resource:') || reference.startsWith('cowork-resource:mcp:')) &&
      reference.endsWith(':' + connector.id)) ||
      reference === `cowork-engineer:mcp:${engineerId}:${connector.slug}:${connector.version}`)
  )
}

function matchesEngineerSkill(source: string | null | undefined, id: number) {
  return Boolean(
    source &&
    (source === `cowork-engineer:skill:${id}` ||
      (source.startsWith('cowork-resource:skill:') && source.endsWith(':' + id)))
  )
}

function formatDate(value?: string | null): string {
  return value?.slice(0, 10) || '—'
}

function EngineerCatalogErrorState({
  kind,
  onRetry
}: {
  kind: 'auth' | 'rate_limit' | 'network' | 'server' | 'unknown'
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const message =
    kind === 'rate_limit'
      ? '请求过于频繁，请稍后重试'
      : kind === 'network'
        ? '网络连接异常，请重试'
        : kind === 'auth'
          ? '登录状态已失效，请重新登录'
          : '工程师市场暂时不可用，请重试'

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="flex items-center gap-3 text-muted-foreground text-sm">
        <span>{message}</span>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden className="mr-1.5 size-3.5" />
          {t('common.retry', { defaultValue: '重试' })}
        </Button>
      </div>
    </div>
  )
}

function isLocalEngineerEnabled(agent: AgentEntity): boolean {
  const configuration = agent.configuration
  if (!configuration || typeof configuration !== 'object') return true
  const engineer = 'engineer' in configuration ? configuration.engineer : undefined
  if (!engineer || typeof engineer !== 'object' || Array.isArray(engineer)) return true
  return !('enabled' in engineer) || engineer.enabled !== false
}

function isEngineerDisabledOnly(preflight: EngineerPreflightResult | null | undefined): boolean {
  return Boolean(
    preflight &&
    !preflight.canRun &&
    preflight.blockedBy.length === 1 &&
    preflight.blockedBy[0]?.kind === 'engineer' &&
    preflight.blockedBy[0]?.reason === 'disabled'
  )
}

function getLocalEngineerMetadata(agent: AgentEntity): Record<string, unknown> {
  const configuration = agent.configuration
  if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) return {}
  const engineer = 'engineer' in configuration ? configuration.engineer : undefined
  return engineer && typeof engineer === 'object' && !Array.isArray(engineer)
    ? (engineer as Record<string, unknown>)
    : {}
}

function getLocalEngineerGuideQuestions(agent: AgentEntity): string[] {
  const questions = getLocalEngineerMetadata(agent).guideQuestions
  return Array.isArray(questions)
    ? questions
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean)
        .slice(0, 3)
    : []
}

function getLocalEngineerVersion(agent: AgentEntity): string {
  const version = getLocalEngineerMetadata(agent).version
  return typeof version === 'string' && version ? version : '1.0.0'
}

function bumpLocalEngineerVersion(version: string): string {
  // 12-31 产品决策：本地工程师暂不展示版本，编辑保存时不再递增修订号，原样保留当前值。
  // 恢复递增时取消下方注释即可。
  return version
  // const parts = version.split('.').map((value) => Number.parseInt(value, 10))
  // if (parts.length === 3 && parts.every(Number.isFinite)) return `${parts[0]}.${parts[1]}.${parts[2] + 1}`
  // return '1.0.1'
}

function EngineerMarketBanner() {
  const { t } = useTranslation()
  const bannerSubtitle = t('workspace.resources.engineerBannerSubtitle')
  const bannerSubtitleParts = bannerSubtitle.split(/(?<=[，,])\s*/u).filter(Boolean)
  return (
    <section
      aria-labelledby="engineer-market-banner-title"
      className="@container/team relative isolate mx-auto w-full max-w-screen-2xl shrink-0 overflow-hidden rounded-2xl"
      style={{
        background:
          'radial-gradient(ellipse 48% 120% at 68% 110%, #c9defd88, transparent), linear-gradient(112deg, #f2f7ff 1%, #ebf4ff 39%, #dceafa 70%, #d6e6ff)'
      }}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-slate-700/5"
      />
      <div className="relative flex h-[clamp(130px,16.8cqw,164px)] w-full items-center px-[clamp(22px,4cqw,58px)] @max-[740px]/team:px-[clamp(22px,4cqw,58px)] @max-[551px]/team:px-[18px] @max-[551px]/team:h-[116px] @max-[360px]/team:h-auto @max-[360px]/team:p-[18px]">
        <div className="relative z-[1] max-w-[56%] @max-[740px]/team:max-w-[55%] @max-[360px]/team:max-w-full">
          <h2
            id="engineer-market-banner-title"
            className="m-0 font-semibold text-[clamp(23px,3cqw,31px)] text-[#14263f] leading-[1.32] tracking-[0.02em] @max-[551px]/team:text-xl">
            {t('workspace.resources.engineerBannerTitle')}
          </h2>
          <p className="mt-[9px] max-w-none text-[clamp(13px,1.6cqw,15px)] text-[#485d78] leading-[1.7] @max-[740px]/team:mt-1.5 @max-[551px]/team:text-[12.5px] @max-[360px]/team:[&_span]:inline">
            {bannerSubtitleParts.map((part, index) => (
              <span key={`${part}-${index}`} className="@max-[740px]/team:inline-block">
                {part}
              </span>
            ))}
          </p>
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 610 160"
          preserveAspectRatio="xMaxYMid slice"
          fill="none"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-[65%] [mask-image:linear-gradient(90deg,transparent_0%,#000_33%)] @max-[740px]/team:[mask-image:linear-gradient(90deg,transparent_17%,#000_43%)] @max-[551px]/team:[mask-image:linear-gradient(90deg,transparent_25%,#000_54%)] @max-[360px]/team:opacity-50">
          <defs>
            <pattern id="engineer-market-team-grid" patternUnits="userSpaceOnUse" width="21" height="21">
              <path stroke="#416c9d" opacity=".105" strokeWidth=".7" d="M0 21V0H21" />
            </pattern>
            <g id="engineer-market-team-bore">
              <circle r="5" />
              <path d="M-8 0H8M0 -8V8" strokeWidth=".6" />
            </g>
            <g id="engineer-market-team-cross">
              <path d="M-4 0H4M0 -4V4" strokeWidth="1.2" />
            </g>
          </defs>
          <rect width="610" height="160" fill="url(#engineer-market-team-grid)" />
          <g stroke="#5c8dcb" strokeWidth=".9" opacity=".42">
            <g transform="translate(215 110) rotate(-22)">
              <circle r="88" strokeDasharray="42 4 2 4" />
              <circle r="68" />
              <circle r="63" />
              <circle r="54" strokeDasharray="7 3 2 3" />
              <circle r="36" />
              <circle r="29" />
              <path d="M-117 0H109M0 -126V102" strokeDasharray="16 4 2 4" />
              <use href="#engineer-market-team-bore" x="-54" />
              <use href="#engineer-market-team-bore" x="54" />
              <use href="#engineer-market-team-bore" y="-54" />
              <use href="#engineer-market-team-bore" y="54" />
              <g transform="rotate(45)">
                <use href="#engineer-market-team-bore" x="-54" />
                <use href="#engineer-market-team-bore" x="54" />
                <use href="#engineer-market-team-bore" y="-54" />
                <use href="#engineer-market-team-bore" y="54" />
              </g>
            </g>
            <path d="M132 42H292M147 21V119M140 104H110L81 133H17M165 77L122 61H90" />
            <path d="M538 143V51l31-18h58M529 143V46l38-22h61M516 143h105M558 57h67M551 70h74M566 88v54m11-54v54m-30-30h75M547 79h74l11 9h-85z" />
            <path d="M518 21H629M532 0V166M595 0V160" strokeDasharray="9 4 2 4" />
            <use href="#engineer-market-team-cross" x="147" y="42" />
            <use href="#engineer-market-team-cross" x="532" y="21" />
            <use href="#engineer-market-team-cross" x="595" y="143" />
          </g>
        </svg>
        <img
          src={engineerMarketTeamImage}
          alt=""
          aria-hidden="true"
          draggable={false}
          width={1817}
          height={866}
          className="pointer-events-none absolute right-[clamp(24px,7cqw,118px)] bottom-[-1px] h-[91%] w-[37%] select-none object-contain object-bottom @[1120px]/team:right-[10%] @[1120px]/team:h-[93%] @[1120px]/team:w-[31%] @max-[740px]/team:right-[3%] @max-[740px]/team:w-[40%] @max-[551px]/team:right-[1.8%] @max-[551px]/team:w-[43%] @max-[360px]/team:hidden"
        />
      </div>
    </section>
  )
}

export default function EngineerCatalogPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const headerTarget = use(CatalogHeaderContext)
  const [keyword, setKeyword] = useState('')
  const [sort, setSort] = useState<'default' | 'latest' | 'hot'>('default')
  const [page, setPage] = useState(1)
  const pageSize = 50
  const query = useMemo(() => ({ keyword: keyword.trim() || undefined, sort, page, pageSize }), [keyword, sort, page])
  const catalog = useOfficialEngineers(query)
  const preflightEngineer = catalog.preflight
  const [selected, setSelected] = useState<EngineerCard | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detail, setDetail] = useState<EngineerDetail | null>(null)
  const [selectedLocalAgent, setSelectedLocalAgent] = useState<AgentEntity | null>(null)
  const [selectedLocalResource, setSelectedLocalResource] = useState<EngineerResourceDetailTarget | null>(null)
  const [localFormOpen, setLocalFormOpen] = useState(false)
  const [localFormAgent, setLocalFormAgent] = useState<AgentEntity | null>(null)
  const [localFormSubmitting, setLocalFormSubmitting] = useState(false)
  const [localPreflight, setLocalPreflight] = useState<EngineerPreflightResult | null>(null)
  const [localSkillUpdates, setLocalSkillUpdates] = useState<Readonly<Record<string, boolean>>>({})
  const [preflight, setPreflight] = useState<Awaited<ReturnType<typeof preflightEngineer>> | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [updatingSkillId, setUpdatingSkillId] = useState<number | null>(null)
  const [view, setView] = useState<'market' | 'mine'>('market')
  const [mineFilter, setMineFilter] = useState<'all' | 'recruited' | 'created'>('all')
  const [removeTarget, setRemoveTarget] = useState<{ agentId: string; official: boolean } | null>(null)
  const [recruitTarget, setRecruitTarget] = useState<{ detail: EngineerDetail; question?: string } | null>(null)
  const [connectQueue, setConnectQueue] = useState<EngineerConnectionQueue | null>(null)
  const [connectBusy, setConnectBusy] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)
  const [connectorAction, setConnectorAction] = useState<{
    kind: 'disconnect' | 'revoke'
    server: McpServer
  } | null>(null)
  const { agents, refetch: refetchAgents, deleteAgent } = useAgents()
  const { createAgent } = useAgentMutations()
  const { updateAgent } = useUpdateAgent()
  const { mcpServers, refetch: refetchMcpServers } = useMcpServers()
  const mcpRuntimeStatuses = useMcpRuntimeStatusMap(mcpServers)
  const localSkillAgentId = selectedLocalAgent?.id ?? localFormAgent?.id
  const { skills: selectedLocalSkills } = useInstalledSkills(localSkillAgentId, {
    enabled: Boolean(localSkillAgentId),
    includeDisabled: true
  })
  const visibleSelectedLocalSkills = useMemo(
    () => selectedLocalSkills.filter((skill) => skill.isBound && !isRuntimeBuiltinSkill(skill)),
    [selectedLocalSkills]
  )
  const localSkillUpdateCount = useMemo(
    () => visibleSelectedLocalSkills.filter((skill) => localSkillUpdates[skill.id]).length,
    [localSkillUpdates, visibleSelectedLocalSkills]
  )
  const { skills: installedSkills } = useInstalledSkills()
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

  const profilesByOfficialId = useMemo(
    () => new Map(catalog.profiles.map((profile) => [profile.officialId, profile])),
    [catalog.profiles]
  )
  const myProfiles = useMemo(() => catalog.profiles.filter((profile) => !profile.removed), [catalog.profiles])
  const localEngineerAgents = useMemo(
    () =>
      agents.filter((agent) => {
        const configuration = agent.configuration
        if (!configuration || typeof configuration !== 'object') return false
        const engineer = 'engineer' in configuration ? configuration.engineer : undefined
        return !!engineer && typeof engineer === 'object' && 'source' in engineer && engineer.source === 'local'
      }),
    [agents]
  )
  const recruitedAgentIds = useMemo(() => new Set(myProfiles.map((profile) => profile.agentId)), [myProfiles])
  const filteredMineProfiles = useMemo(() => (mineFilter === 'created' ? [] : myProfiles), [mineFilter, myProfiles])
  const filteredLocalAgents = useMemo(
    () => (mineFilter === 'recruited' ? [] : localEngineerAgents.filter((agent) => !recruitedAgentIds.has(agent.id))),
    [localEngineerAgents, mineFilter, recruitedAgentIds]
  )
  const selectedProfile = selected ? profilesByOfficialId.get(selected.id) : undefined
  const selectedRecruited = Boolean(selectedProfile && !selectedProfile.removed)
  const selectedCanUpdate = Boolean(selectedRecruited && selectedProfile?.updateAvailable)
  const selectedOfficialConnectorStates = useMemo<Readonly<Record<number, EngineerConnectorLocalState>>>(() => {
    if (!detail) return {}
    return Object.fromEntries(
      detail.connectors.map((connector) => {
        const server = mcpServers.find((candidate) =>
          matchesEngineerConnector(candidate.reference, detail.id, connector)
        )
        return [connector.id, server ? { server, runtimeStatus: mcpRuntimeStatuses[server.id] } : {}]
      })
    )
  }, [detail, mcpRuntimeStatuses, mcpServers])
  const selectedSkillCache = useMemo(
    () =>
      Object.fromEntries(
        (detail?.skills ?? []).map((skill) => {
          const local = installedSkills.find((candidate) => matchesEngineerSkill(candidate.sourceUrl, skill.id))
          return [
            skill.id,
            {
              localVersion: local?.version ?? undefined,
              outdated: false
            }
          ]
        })
      ),
    [detail, installedSkills]
  )
  const localFormInitialValues = useMemo<EngineerLocalFormInitialValues | undefined>(() => {
    if (!localFormAgent) return undefined
    const metadata = getLocalEngineerMetadata(localFormAgent)
    const agentType = localFormAgent.type === 'local' ? 'pi-durable' : localFormAgent.type
    const permissionMode = metadata.permissionMode
    return {
      avatar: typeof localFormAgent.configuration?.avatar === 'string' ? localFormAgent.configuration.avatar : '🧪',
      name: localFormAgent.name,
      description: localFormAgent.description,
      prompt: localFormAgent.instructions ?? '',
      guideQuestions: getLocalEngineerGuideQuestions(localFormAgent),
      skillIds: selectedLocalSkills
        .filter((skill) => skill.isBound && !isRuntimeBuiltinSkill(skill))
        .map((skill) => skill.id),
      mcpServerIds: localFormAgent.mcps ?? [],
      modelId: localFormAgent.model ?? undefined,
      agentType,
      avatarImageUrl: localFormAgent.avatarSrc,
      version: getLocalEngineerVersion(localFormAgent),
      updatedAt: localFormAgent.updatedAt,
      ...(typeof permissionMode === 'string'
        ? { permissionMode: permissionMode as EngineerLocalFormValues['permissionMode'] }
        : {})
    }
  }, [localFormAgent, selectedLocalSkills])

  const recruitSkillStatuses = useMemo<Record<number, EngineerRecruitSkillPreparation>>(() => {
    const target = recruitTarget?.detail
    if (!target) return {}
    return Object.fromEntries(
      target.skills.map((skill) => {
        const local = installedSkills.find((candidate) => matchesEngineerSkill(candidate.sourceUrl, skill.id))
        if (skill.status !== 'active') {
          return [
            skill.id,
            {
              status: skill.status === 'disabled' ? 'disabled' : 'unavailable',
              detail: skill.statusReason || skill.offlineReason || t('workspace.resources.engineerSkillUnavailable')
            }
          ]
        }
        if (!local) return [skill.id, { status: 'missing' }]
        return [
          skill.id,
          { status: local.isGlobalEnabled ? 'cached' : 'disabled', localVersion: local.version ?? undefined }
        ]
      })
    )
  }, [installedSkills, recruitTarget, t])

  const recruitConnectorStatuses = useMemo<Record<number, EngineerRecruitConnectorPreparation>>(() => {
    const target = recruitTarget?.detail
    if (!target) return {}
    return Object.fromEntries(
      target.connectors.map((connector) => {
        const server = mcpServers.find((candidate) =>
          matchesEngineerConnector(candidate.reference, target.id, connector)
        )
        if (connector.status !== 'active') {
          return [
            connector.id,
            {
              status: connector.status === 'disabled' ? 'disabled' : 'unavailable',
              detail:
                connector.statusReason ||
                connector.offlineReason ||
                t('workspace.resources.engineerConnectorUnavailable')
            }
          ]
        }
        if (!server) return [connector.id, { status: 'not_installed' }]
        const runtime = mcpRuntimeStatuses[server.id]
        if (runtime && runtime.lastCheckedAt > 0 && runtime.state === 'error') {
          return [connector.id, { status: 'error', localResourceId: server.id, server, detail: runtime.lastError }]
        }
        if (runtime && runtime.lastCheckedAt > 0 && runtime.state === 'connected') {
          return [connector.id, { status: 'connected', localResourceId: server.id, server }]
        }
        if (runtime && runtime.lastCheckedAt > 0 && runtime.state === 'connecting') {
          return [
            connector.id,
            {
              status: runtime.authorizing ? 'not_authorized' : 'connecting',
              localResourceId: server.id,
              server
            }
          ]
        }
        return [
          connector.id,
          {
            status:
              server.isActive && server.isTrusted === true
                ? 'authorized'
                : server.isActive
                  ? 'not_authorized'
                  : 'not_connected',
            localResourceId: server.id,
            server
          }
        ]
      })
    )
  }, [mcpRuntimeStatuses, mcpServers, recruitTarget, t])

  const headerActions = (
    <>
      <CatalogHeaderSearch
        value={keyword}
        onValueChange={(value) => {
          setKeyword(value)
          setPage(1)
        }}
        placeholder={t('workspace.resources.engineerSearch')}
        aria-label={t('workspace.resources.engineerSearch')}
      />
      <CatalogAddButton
        aria-haspopup="dialog"
        onClick={() => {
          setSelectedLocalAgent(null)
          setLocalFormAgent(null)
          setLocalFormOpen(true)
        }}>
        {t('workspace.resources.createEngineer')}
      </CatalogAddButton>
    </>
  )

  const openDetail = async (item: EngineerCard) => {
    setSelectedLocalResource(null)
    setSelectedLocalAgent(null)
    setSelected(item)
    setDetail(null)
    setPreflight(null)
    setDetailLoading(true)
    try {
      const nextDetail = await catalog.detail(item.id)
      setDetail(nextDetail)
      const profile = catalog.profiles.find((candidate) => candidate.officialId === item.id && !candidate.removed)
      if (profile) setPreflight(await catalog.preflight(profile.agentId))
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setDetailLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    if (!selectedLocalAgent) {
      setLocalPreflight(null)
      return
    }
    void preflightEngineer(selectedLocalAgent.id).then(
      (result) => {
        if (!cancelled) setLocalPreflight(result)
      },
      () => {
        if (!cancelled) setLocalPreflight(null)
      }
    )
    return () => {
      cancelled = true
    }
  }, [preflightEngineer, selectedLocalAgent])

  useEffect(() => {
    if (!selectedLocalAgent || visibleSelectedLocalSkills.length === 0) {
      setLocalSkillUpdates({})
      return
    }
    let cancelled = false
    void Promise.all(
      visibleSelectedLocalSkills.map(async (skill) => {
        try {
          const result = await ipcApi.request('skill.remote.check', { skillId: skill.id })
          return [skill.id, result.state === 'available'] as const
        } catch {
          return [skill.id, false] as const
        }
      })
    ).then((entries) => {
      if (!cancelled) setLocalSkillUpdates(Object.fromEntries(entries))
    })
    return () => {
      cancelled = true
    }
  }, [selectedLocalAgent, visibleSelectedLocalSkills])

  const openEngineerTask = (agentId: string, question?: string) => {
    setSelected(null)
    openRoute('/app/new-task', {
      mode: 'agent',
      agentId,
      ...(question ? { guideQuestion: question } : {})
    })
  }

  const openConnectorSettings = (serverId?: string) => {
    void navigate({
      to: '/app/skills-connectors',
      search: {
        tab: 'connector',
        connectorView: 'installed',
        ...(serverId ? { serverId } : {})
      }
    })
  }

  const handleMarketAction = async (item: EngineerCard) => {
    const profile = profilesByOfficialId.get(item.id)
    if (profile && !profile.removed && !profile.updateAvailable) {
      openEngineerTask(profile.agentId)
      return
    }

    setBusyId(item.id)
    try {
      if (profile?.updateAvailable) {
        const latest = await catalog.detail(item.id)
        if (!latest.contentHash) throw new Error(t('workspace.resources.engineerUpdateTargetMissing'))
        await catalog.update({
          id: item.id,
          version: profile.currentVersion,
          contentHash: profile.currentContentHash,
          targetVersion: latest.version,
          targetContentHash: latest.contentHash
        })
        toast.success(t('workspace.resources.engineerUpdated'))
        await startUpdatedConnectorQueue(latest, profile.agentId)
      } else {
        const nextDetail = await catalog.detail(item.id)
        setRecruitTarget({ detail: nextDetail })
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusyId(null)
    }
  }

  const handleMarketPrimaryAction = async (item: EngineerCard) => {
    const profile = profilesByOfficialId.get(item.id)
    if (profile && !profile.removed) {
      if (!profile.isEnabled) {
        await handleToggle(profile.agentId, true)
      } else {
        openEngineerTask(profile.agentId)
      }
      return
    }
    await handleMarketAction(item)
  }

  const handleToggle = async (agentId: string, isEnabled: boolean) => {
    try {
      await catalog.toggle(agentId, isEnabled)
      await refreshSelectedPreflight(agentId)
      toast.success(t('workspace.resources.engineerStatusUpdated'))
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const handleLocalToggle = async (agent: AgentEntity, isEnabled: boolean) => {
    try {
      const currentConfiguration =
        agent.configuration && typeof agent.configuration === 'object' && !Array.isArray(agent.configuration)
          ? agent.configuration
          : {}
      const updated = await updateAgent(
        {
          id: agent.id,
          configuration: {
            ...currentConfiguration,
            engineer: {
              ...getLocalEngineerMetadata(agent),
              source: 'local',
              enabled: isEnabled
            }
          }
        },
        { showSuccessToast: false }
      )
      if (!updated) return
      setSelectedLocalAgent((current) => (current?.id === updated.id ? updated : current))
      await refetchAgents()
      void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
      toast.success(t('workspace.resources.engineerStatusUpdated'))
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const handleGuideAction = async (item: EngineerDetail, question: string) => {
    const profile = profilesByOfficialId.get(item.id)
    if (profile && !profile.removed) {
      if (!profile.isEnabled) return
      setBusyId(item.id)
      try {
        openEngineerTask(profile.agentId, question)
      } catch (cause) {
        toast.error(cause instanceof Error ? cause.message : String(cause))
      } finally {
        setBusyId(null)
      }
      return
    }

    setRecruitTarget({ detail: item, question })
  }

  const refreshSelectedPreflight = async (agentId: string) => {
    if (!selectedProfile || selectedProfile.agentId !== agentId) return
    try {
      setPreflight(await catalog.preflight(agentId))
    } catch {
      setPreflight(null)
    }
  }

  const startConnectorQueue = async (
    detail: EngineerDetail,
    agentId: string,
    question?: string,
    reason: EngineerConnectionQueue['reason'] = 'recruit'
  ) => {
    const installed = await refetchMcpServers()
    const activeConnectors = detail.connectors.filter(
      (connector) => connector.status === 'active' && connector.enabled === 1
    )
    const servers = (installed?.items ?? []).filter(
      (candidate: McpServer) =>
        activeConnectors.some((connector) => matchesEngineerConnector(candidate.reference, detail.id, connector)) &&
        (!candidate.isActive || candidate.isTrusted !== true)
    )
    if (servers.length > 0) {
      setConnectError(null)
      setConnectQueue({ agentId, question, reason, servers, index: 0 })
      return
    }
    if (reason === 'update') return
    if (question) {
      openEngineerTask(agentId, question)
    } else {
      openRoute('/app/agents', { agentId })
    }
  }

  const finishConnectorQueue = async () => {
    if (!connectQueue) return
    const { agentId, question, reason = 'recruit' } = connectQueue
    setConnectQueue(null)
    setConnectError(null)
    await refreshSelectedPreflight(agentId)
    if (reason === 'update') {
      toast.success(t('workspace.resources.engineerConnectorUpdated'))
      return
    }
    if (question) {
      openEngineerTask(agentId, question)
    } else {
      openRoute('/app/agents', { agentId })
    }
  }

  const connectCurrentConnector = async () => {
    const current = connectQueue?.servers[connectQueue.index]
    if (!connectQueue || !current || connectBusy) return
    const queueAgentId = connectQueue.agentId
    setConnectBusy(true)
    setConnectError(null)
    try {
      trustUpdatePromiseRef.current = null
      trustServerIdRef.current = current.id
      let trustedServer: McpServer | null
      try {
        trustedServer = await ensureServerTrusted(current)
      } finally {
        trustServerIdRef.current = undefined
      }
      if (!trustedServer) {
        setConnectError(
          t('workspace.resources.engineerConnectAuthorizationCancelled', {
            defaultValue: '连接器授权未完成，请确认授权后重试。'
          })
        )
        return
      }
      const trustUpdate = trustUpdatePromiseRef.current
      if (trustUpdate) await Promise.resolve(trustUpdate)
      await connectEngineerConnector(current, {
        ensureTrusted: async () => trustedServer,
        update: (active) => updateMcpServer({ params: { id: current.id }, body: { isActive: active } }),
        getVersion: () => ipcApi.request('mcp.server.get_version', { serverId: current.id, connect: true }),
        refreshTools: () => ipcApi.request('mcp.server.refresh_tools', { serverId: current.id }),
        stop: () => ipcApi.request('mcp.server.stop', { serverId: current.id }),
        refetch: async () => {
          await refetchMcpServers()
        }
      })
      toast.info(
        t('workspace.resources.engineerBrowserAuthorizationOpened', {
          defaultValue: '已打开浏览器授权页面，请在浏览器中完成授权。'
        })
      )
      await refreshSelectedPreflight(queueAgentId)
      if (connectQueue.index + 1 >= connectQueue.servers.length) {
        await finishConnectorQueue()
      } else {
        setConnectQueue((currentQueue) =>
          currentQueue ? { ...currentQueue, index: currentQueue.index + 1 } : currentQueue
        )
      }
    } catch (cause) {
      // Keep the connector configuration and trust decision so retry can reuse
      // them, but do not leave a failed connection marked as active.
      setConnectError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setConnectBusy(false)
    }
  }

  const skipCurrentConnector = async () => {
    const current = connectQueue?.servers[connectQueue.index]
    if (!connectQueue || !current || connectBusy) return
    const queueAgentId = connectQueue.agentId
    setConnectBusy(true)
    try {
      await refreshSelectedPreflight(queueAgentId)
      if (connectQueue.index + 1 >= connectQueue.servers.length) {
        await finishConnectorQueue()
      } else {
        setConnectError(null)
        setConnectQueue((currentQueue) =>
          currentQueue ? { ...currentQueue, index: currentQueue.index + 1 } : currentQueue
        )
      }
    } finally {
      setConnectBusy(false)
    }
  }

  const closeConnectorQueue = () => {
    setConnectQueue(null)
    setConnectError(null)
  }

  const confirmRecruit = async (goToConnect: boolean) => {
    if (!recruitTarget) return
    const { detail, question } = recruitTarget
    if (detail.canRecruit === false) return
    setBusyId(detail.id)
    try {
      await catalog.recruit(detail)
      const profiles = await ipcApi.request('enterprise.engineers.mine')
      const recruited = profiles.find((candidate) => candidate.officialId === detail.id && !candidate.removed)
      if (!recruited) {
        throw new Error(t('workspace.resources.engineerRecruitFailed'))
      }
      toast.success(t('workspace.resources.engineerRecruited'))
      setRecruitTarget(null)
      if (goToConnect) {
        await startConnectorQueue(detail, recruited.agentId, question)
      } else if (question) {
        openEngineerTask(recruited.agentId, question)
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
      // 确认期间权限可能变化，刷新清单以显示当前缺失项
      await catalog.detail(detail.id).then(
        (latest) => setRecruitTarget({ detail: latest, question }),
        () => undefined
      )
    } finally {
      setBusyId(null)
    }
  }

  const startUpdatedConnectorQueue = async (detail: EngineerDetail, agentId: string) => {
    try {
      await startConnectorQueue(detail, agentId, undefined, 'update')
    } catch {
      toast.warning(t('workspace.resources.engineerConnectorCheckFailed'))
    }
  }

  const handleLocalFormSubmit = async (values: EngineerLocalFormValues) => {
    setLocalFormSubmitting(true)
    try {
      if (!localFormAgent) {
        const command = buildCreateAgentCommand({
          agentType: values.agentType,
          permissionMode: values.permissionMode,
          avatar: values.avatar,
          ...(values.avatarImage && values.avatarImage.length > 0 ? { avatarImage: values.avatarImage } : {}),
          name: values.name,
          modelId: values.modelId,
          description: values.description,
          prompt: values.prompt,
          knowledgeBaseIds: [],
          skillIds: values.skillIds,
          mcpServerIds: values.mcpServerIds,
          disabledTools: [],
          channels: []
        })
        const created = await createAgent({
          ...command,
          configuration: {
            ...command.configuration,
            engineer: {
              source: 'local',
              enabled: true,
              version: '1.0.0',
              guideQuestions: values.guideQuestions,
              permissionMode: values.permissionMode
            }
          }
        })
        await refetchAgents()
        void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
        setView('mine')
        setLocalFormOpen(false)
        setLocalFormAgent(null)
        setSelectedLocalAgent(created)
        return
      }

      const currentConfiguration =
        localFormAgent.configuration && typeof localFormAgent.configuration === 'object'
          ? localFormAgent.configuration
          : {}
      const currentEngineer = getLocalEngineerMetadata(localFormAgent)
      const updated = await updateAgent(
        {
          id: localFormAgent.id,
          name: values.name,
          description: values.description,
          instructions: values.prompt,
          model: values.modelId,
          mcps: values.mcpServerIds,
          ...(values.skillUpdates?.length ? { skillUpdates: values.skillUpdates } : {}),
          configuration: {
            ...currentConfiguration,
            avatar: values.avatar,
            engineer: {
              ...currentEngineer,
              source: 'local',
              enabled: isLocalEngineerEnabled(localFormAgent),
              version: bumpLocalEngineerVersion(getLocalEngineerVersion(localFormAgent)),
              guideQuestions: values.guideQuestions,
              permissionMode: values.permissionMode
            }
          }
        },
        { showSuccessToast: false }
      )
      if (!updated) return
      if (values.avatarImage && values.avatarImage.length > 0) {
        await ipcApi.request('agent.set_avatar', {
          agentId: localFormAgent.id,
          avatar: { kind: 'image', data: values.avatarImage }
        })
      } else if (localFormAgent.avatarSrc) {
        await ipcApi.request('agent.set_avatar', {
          agentId: localFormAgent.id,
          avatar: { kind: 'emoji', emoji: values.avatar || '🧪' }
        })
      }
      await refetchAgents()
      void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
      setLocalFormOpen(false)
      setLocalFormAgent(null)
      setSelectedLocalAgent(updated)
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLocalFormSubmitting(false)
    }
  }

  const confirmRemove = async () => {
    if (!removeTarget) return
    try {
      if (removeTarget.official) {
        await catalog.remove(removeTarget.agentId)
        toast.success(t('workspace.resources.engineerRemoved'))
      } else {
        await deleteAgent(removeTarget.agentId)
        await refetchAgents()
        void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
      }
      setSelected(null)
      setSelectedLocalAgent(null)
      setRemoveTarget(null)
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const handleDetailAction = async () => {
    if (!detail) return
    if (selectedRecruited && !selectedCanUpdate && selectedProfile) {
      if (!selectedProfile.isEnabled) return
      openEngineerTask(selectedProfile.agentId)
      return
    }
    if (!selectedRecruited) {
      setSelected(null)
      setRecruitTarget({ detail })
      return
    }
    setBusyId(detail.id)
    try {
      if (selectedCanUpdate && selectedProfile?.currentContentHash && detail.contentHash) {
        await catalog.update({
          id: detail.id,
          version: selectedProfile.currentVersion,
          contentHash: selectedProfile.currentContentHash,
          targetVersion: detail.version,
          targetContentHash: detail.contentHash
        })
        toast.success(t('workspace.resources.engineerUpdated'))
        setSelected(null)
        await startUpdatedConnectorQueue(detail, selectedProfile.agentId)
        return
      }
      setSelected(null)
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusyId(null)
    }
  }

  const handleSkillUpdate = async (skill: EngineerSkill) => {
    if (!selectedRecruited || updatingSkillId !== null) return
    setUpdatingSkillId(skill.id)
    try {
      await ipcApi.request('enterprise.engineers.update_skill', {
        officialSkillId: skill.id,
        expectedVersion: skill.version
      })
      toast.success(t('workspace.resources.engineerSkillUpdated'))
      if (selected) setDetail(await catalog.detail(selected.id))
      await refetchAgents()
      if (selectedProfile) await refreshSelectedPreflight(selectedProfile.agentId)
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setUpdatingSkillId(null)
    }
  }

  const repairEngineer = async () => {
    if (!selectedProfile || busyId !== null) return
    const profile = selectedProfile
    setBusyId(profile.officialId)
    try {
      await catalog.update({
        id: profile.officialId,
        version: profile.currentVersion,
        contentHash: profile.currentContentHash,
        targetVersion: profile.currentVersion,
        targetContentHash: profile.currentContentHash,
        purpose: 'repair'
      })
      await refetchAgents()
      await refreshSelectedPreflight(profile.agentId)
      toast.success('工程师资源已修复')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusyId(null)
    }
  }

  const confirmConnectorAction = async () => {
    if (!connectorAction) return
    const { kind, server } = connectorAction
    setConnectorAction(null)
    try {
      if (kind === 'disconnect') {
        await updateMcpServer({ params: { id: server.id }, body: { isActive: false } })
        await ipcApi.request('mcp.server.stop', { serverId: server.id })
        toast.success(t('workspace.resources.engineerConnectorDisconnected', { defaultValue: '连接器已断开' }))
      } else if (kind === 'revoke') {
        await ipcApi.request('mcp.server.cancel_authorization', { serverId: server.id }).catch(() => undefined)
        await updateMcpServer({ params: { id: server.id }, body: { isActive: false, isTrusted: false } })
        await ipcApi.request('mcp.server.stop', { serverId: server.id }).catch(() => undefined)
        toast.success(t('workspace.resources.engineerAuthorizationRevoked', { defaultValue: '个人授权已撤销' }))
      }
      await refetchMcpServers()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const queueConnectorAction = (kind: 'disconnect' | 'revoke', server: McpServer) => {
    setConnectorAction({ kind, server })
  }

  if (catalog.loading && catalog.items.length === 0) {
    return (
      <>
        {headerTarget ? createPortal(headerActions, headerTarget) : null}
        <div className="flex h-full items-center justify-center">
          <Spinner text={t('common.loading')} />
        </div>
      </>
    )
  }

  const renderMarketCard = (item: EngineerCard) => {
    const profile = profilesByOfficialId.get(item.id)
    const recruited = Boolean(profile && !profile.removed)
    const updateAvailable = Boolean(profile?.updateAvailable)
    const actionLabel = recruited
      ? profile?.isEnabled
        ? t('workspace.resources.engineerUse')
        : t('workspace.resources.engineerEnable')
      : t('workspace.resources.engineerRecruit')

    return (
      <article key={item.id} className={engineerCardClassName}>
        <button
          type="button"
          className="absolute inset-0 z-[1] cursor-pointer rounded-2xl focus-visible:outline-ring"
          aria-label={item.name}
          onClick={() => void openDetail(item)}
        />
        <div className="flex min-w-0 items-start gap-3">
          <EngineerAvatar
            name={item.name}
            colorKey={String(item.id)}
            fileCode={item.iconFileCode}
            className="size-11 rounded-xl text-lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <h3 className="min-w-0 truncate font-semibold text-[15px] leading-5">{item.name}</h3>
              <span className="shrink-0 text-muted-foreground text-xs">
                v{recruited ? profile?.currentVersion : item.version}
              </span>
              {updateAvailable ? (
                <Badge className={updateBadgeClassName}>{t('workspace.resources.engineerUpdateAvailable')}</Badge>
              ) : null}
              {recruited && !profile?.isEnabled ? (
                <Badge variant="secondary" className="px-1.5 py-px text-[11px]">
                  {t('workspace.resources.engineerClosed')}
                </Badge>
              ) : null}
            </div>
          </div>
          <div className="relative z-[2] flex shrink-0 items-center gap-1">
            {updateAvailable ? (
              <Button
                size="sm"
                variant="ghost"
                className={updateButtonClassName}
                disabled={busyId === item.id}
                title={t('workspace.resources.engineerUpdateTooltip')}
                onClick={() => void handleMarketAction(item)}>
                {t('workspace.resources.engineerUpdate')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={recruited ? (profile?.isEnabled ? 'secondary' : 'outline') : 'default'}
              className="h-7 rounded-lg px-2 text-xs"
              disabled={busyId === item.id}
              onClick={() => void handleMarketPrimaryAction(item)}>
              {busyId === item.id ? t('workspace.resources.engineerRecruiting') : actionLabel}
            </Button>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 min-h-11 text-[13px] text-muted-foreground leading-[22px]">
          {item.description || t('library.skill_detail.no_description')}
        </p>
        <div className="mt-4 flex items-center justify-between gap-3 border-border-subtle border-t pt-3 text-muted-foreground text-xs">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <Clock3 className="size-3.5 shrink-0" />
            {t('workspace.resources.engineerUpdatedAt', { date: formatDate(item.publishedAt) })}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <UsersRound className="size-3.5" />
            {item.recruitCount} {t('workspace.resources.engineerRecruitCount')}
          </span>
        </div>
      </article>
    )
  }

  const renderRecruitedCard = (profile: (typeof catalog.profiles)[number]) => {
    const item = catalog.items.find((candidate) => candidate.id === profile.officialId)
    if (!item) return null
    const agent = agents.find((candidate) => candidate.id === profile.agentId)
    const actionLabel = profile.isEnabled
      ? t('workspace.resources.engineerUse')
      : t('workspace.resources.engineerEnable')

    return (
      <article key={profile.agentId} className={engineerCardClassName}>
        <button
          type="button"
          className="absolute inset-0 z-[1] cursor-pointer rounded-2xl focus-visible:outline-ring"
          aria-label={agent?.name ?? item.name}
          onClick={() => void openDetail(item)}
        />
        <div className="flex min-w-0 items-start gap-3">
          <CatalogAvatar
            name={agent?.name ?? item.name}
            colorKey={profile.agentId}
            className="size-11 rounded-xl text-lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <h3 className="min-w-0 truncate font-semibold text-[15px] leading-5">{agent?.name ?? item.name}</h3>
              <span className="shrink-0 text-muted-foreground text-xs">v{profile.currentVersion}</span>
              {profile.updateAvailable ? (
                <Badge className={updateBadgeClassName}>{t('workspace.resources.engineerUpdateAvailable')}</Badge>
              ) : null}
              {!profile.isEnabled ? (
                <Badge variant="secondary" className="px-1.5 py-px text-[11px]">
                  {t('workspace.resources.engineerClosed')}
                </Badge>
              ) : null}
            </div>
          </div>
          <div className="relative z-[2] flex shrink-0 items-center gap-1">
            {profile.updateAvailable ? (
              <Button
                size="sm"
                variant="ghost"
                className={updateButtonClassName}
                title={t('workspace.resources.engineerUpdateTooltip')}
                onClick={() => void handleMarketAction(item)}>
                {t('workspace.resources.engineerUpdate')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={profile.isEnabled ? 'secondary' : 'outline'}
              className="h-7 rounded-lg px-2 text-xs"
              onClick={() =>
                profile.isEnabled ? openEngineerTask(profile.agentId) : void handleToggle(profile.agentId, true)
              }>
              {actionLabel}
            </Button>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 min-h-11 text-[13px] text-muted-foreground leading-[22px]">
          {item.description || t('library.skill_detail.no_description')}
        </p>
        <div className="mt-4 flex items-center justify-between gap-3 border-border-subtle border-t pt-3 text-muted-foreground text-xs">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <Clock3 className="size-3.5 shrink-0" />
            {t('workspace.resources.engineerUpdatedAt', { date: formatDate(item.publishedAt) })}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <UsersRound className="size-3.5" />
            {item.recruitCount} {t('workspace.resources.engineerRecruitCount')}
          </span>
        </div>
      </article>
    )
  }

  const renderLocalCard = (agent: (typeof localEngineerAgents)[number]) => {
    const isEnabled = isLocalEngineerEnabled(agent)
    return (
      <article key={agent.id} className={engineerCardClassName}>
        <button
          type="button"
          className="absolute inset-0 z-[1] cursor-pointer rounded-2xl focus-visible:outline-ring"
          aria-label={agent.name}
          onClick={() => {
            setSelectedLocalResource(null)
            setSelectedLocalAgent(agent)
          }}
        />
        <div className="flex min-w-0 items-start gap-3">
          <CatalogAvatar
            name={agent.name}
            colorKey={agent.id}
            iconUrl={agent.avatarSrc}
            className="size-11 rounded-xl text-lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <h3 className="min-w-0 truncate font-semibold text-[15px] leading-5">{agent.name}</h3>
              {/* 12-31 产品决策：本地工程师暂不展示版本
              <span className="shrink-0 text-muted-foreground text-xs">v{getLocalEngineerVersion(agent)}</span>
              */}
              {!isEnabled ? (
                <Badge variant="secondary" className="px-1.5 py-px text-[11px]">
                  {t('workspace.resources.engineerClosed')}
                </Badge>
              ) : null}
            </div>
          </div>
          <Button
            size="sm"
            variant={isEnabled ? 'secondary' : 'outline'}
            className="relative z-[2] h-7 rounded-lg px-2 text-xs"
            onClick={() => (isEnabled ? openEngineerTask(agent.id) : void handleLocalToggle(agent, true))}>
            {isEnabled ? t('workspace.resources.engineerUse') : t('workspace.resources.engineerEnable')}
          </Button>
        </div>
        <p className="mt-3 line-clamp-2 min-h-11 text-[13px] text-muted-foreground leading-[22px]">
          {agent.description || t('library.skill_detail.no_description')}
        </p>
        <div className="mt-4 flex items-center justify-between gap-3 border-border-subtle border-t pt-3 text-muted-foreground text-xs">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <Clock3 className="size-3.5 shrink-0" />
            {t('workspace.resources.engineerUpdatedAt', { date: formatDate(agent.updatedAt) })}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <HardDrive className="size-3.5" />
            {t('workspace.resources.engineerOnlyLocal')}
          </span>
        </div>
      </article>
    )
  }

  return (
    <div className="@container/catalog mx-auto flex h-full w-full min-w-0 flex-col gap-4 overflow-hidden px-6 pb-4">
      {headerTarget ? createPortal(headerActions, headerTarget) : <div className="flex shrink-0 items-center gap-2" />}
      <EngineerMarketBanner />

      <Tabs
        value={view}
        onValueChange={(value) => setView(value as typeof view)}
        className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="mx-auto flex w-full max-w-screen-2xl min-w-0 shrink-0 items-center gap-4 border-border-subtle border-b">
          <TabsList className={catalogSecondaryListClass + ' min-w-0 flex-1 overflow-x-auto'}>
            <TabsTrigger value="market" className={secondaryTabClassName}>
              {t('workspace.resources.engineerMarket')}
            </TabsTrigger>
            <TabsTrigger value="mine" className={secondaryTabClassName}>
              {t('workspace.resources.myEngineers')}
              <Badge variant="secondary" className="ml-1 px-1.5 py-px text-[11px]">
                {myProfiles.length + localEngineerAgents.length}
              </Badge>
            </TabsTrigger>
          </TabsList>
          <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2 pb-1">
            {view === 'market' ? (
              <SegmentedControl
                value={sort}
                onValueChange={(value) => {
                  setSort(value)
                  setPage(1)
                }}
                size="sm"
                aria-label={t('workspace.resources.engineerSortLabel')}
                options={[
                  { value: 'default', label: t('workspace.resources.engineerSortDefault') },
                  { value: 'latest', label: t('workspace.resources.engineerSortLatest') },
                  { value: 'hot', label: t('workspace.resources.engineerSortHot') }
                ]}
              />
            ) : null}
          </div>
        </div>

        <TabsContent value="market" className="flex min-h-0 flex-1 flex-col">
          {catalog.error && catalog.items.length === 0 ? (
            <EngineerCatalogErrorState kind={catalog.errorKind} onRetry={() => void catalog.refreshMarket()} />
          ) : catalog.items.length === 0 ? (
            <EmptyState title={t('workspace.resources.engineerNoResults')} className="flex-1" />
          ) : (
            <>
              {catalog.error ? (
                <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-sm">
                  <span className="text-warning-subtle-foreground">{catalog.error}</span>
                  <Button variant="outline" size="sm" onClick={() => void catalog.refreshMarket()}>
                    {t('common.retry', { defaultValue: '重试' })}
                  </Button>
                </div>
              ) : null}
              <div className="min-h-0 flex-1 overflow-auto">
                <div className="mx-auto grid w-full max-w-screen-2xl grid-cols-1 gap-4 pb-4 @[700px]/catalog:grid-cols-2 @[1100px]/catalog:grid-cols-3">
                  {catalog.items.map(renderMarketCard)}
                </div>
              </div>
            </>
          )}
          {(page > 1 || catalog.total > pageSize) && (
            <div className="flex shrink-0 items-center justify-center gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1 || catalog.loading}
                onClick={() => setPage(page - 1)}>
                {t('common.previous')}
              </Button>
              <span className="text-muted-foreground text-sm tabular-nums">
                {page} / {Math.max(page, Math.ceil(catalog.total / pageSize))}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page * pageSize >= catalog.total || catalog.loading}
                onClick={() => setPage(page + 1)}>
                {t('common.next')}
              </Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="mine" className="flex min-h-0 flex-1 flex-col">
          <div className="mx-auto mb-3 flex w-full max-w-screen-2xl shrink-0 items-center justify-between gap-3">
            <SegmentedControl
              value={mineFilter}
              onValueChange={setMineFilter}
              size="sm"
              className="rounded-full [&_[data-state=checked]]:bg-foreground [&_[data-state=checked]]:text-background [&_[role=radio]]:rounded-full dark:[&_[data-state=checked]]:bg-foreground dark:[&_[data-state=checked]]:text-background"
              aria-label={t('workspace.resources.engineerMineFilterLabel')}
              options={(['all', 'recruited', 'created'] as const).map((filter) => ({
                value: filter,
                label: (
                  <>
                    {t(mineFilterLabels[filter])}
                    <span className="ml-1 opacity-70">
                      {filter === 'all'
                        ? myProfiles.length + localEngineerAgents.length
                        : filter === 'recruited'
                          ? myProfiles.length
                          : localEngineerAgents.length}
                    </span>
                  </>
                )
              }))}
            />
          </div>
          {filteredMineProfiles.length === 0 && filteredLocalAgents.length === 0 ? (
            <EmptyState title={t('workspace.resources.noMyEngineers')} className="flex-1" />
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              <div className="mx-auto grid w-full max-w-screen-2xl grid-cols-1 gap-4 pb-4 @[700px]/catalog:grid-cols-2 @[1100px]/catalog:grid-cols-3">
                {filteredMineProfiles.map(renderRecruitedCard)}
                {filteredLocalAgents.map(renderLocalCard)}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <EngineerDetailDialog
        open={Boolean(selected)}
        detail={detail}
        loading={detailLoading}
        recruited={selectedRecruited}
        enabled={selectedProfile?.isEnabled ?? true}
        updateAvailable={selectedCanUpdate}
        currentVersion={selectedProfile?.currentVersion}
        latestVersion={selectedProfile?.latestVersion ?? detail?.version}
        preflight={preflight}
        skillCache={selectedSkillCache}
        updatingSkillId={updatingSkillId}
        busy={Boolean(selected && busyId === selected.id)}
        onOpenChange={(open) => !open && !busyId && setSelected(null)}
        onRecruit={() => {
          if (!detail) return
          setSelected(null)
          setRecruitTarget({ detail })
        }}
        onUse={() => {
          if (!selectedProfile?.isEnabled) return
          openEngineerTask(selectedProfile.agentId)
        }}
        onToggle={(enabled) => {
          if (selectedProfile) void handleToggle(selectedProfile.agentId, enabled)
        }}
        onUpdate={() => void handleDetailAction()}
        onRepair={selectedRecruited ? () => void repairEngineer() : undefined}
        onUpdateSkill={selectedRecruited ? (skill) => void handleSkillUpdate(skill) : undefined}
        onGuideAction={(question) => {
          if (detail) void handleGuideAction(detail, question)
        }}
        onOpenConnectorSettings={(serverId) => {
          setRecruitTarget(null)
          openConnectorSettings(serverId)
        }}
        officialConnectorStates={selectedOfficialConnectorStates}
        onDisconnectConnector={(server) => queueConnectorAction('disconnect', server)}
        onRevokeConnector={(server) => queueConnectorAction('revoke', server)}
        onManageMemory={() => {
          if (selectedProfile) openPersonalMemoryDialog(selectedProfile.agentId)
        }}
        onRemove={() => {
          if (selectedProfile) setRemoveTarget({ agentId: selectedProfile.agentId, official: true })
        }}
      />

      <Dialog
        open={Boolean(selectedLocalAgent)}
        onOpenChange={(open) => {
          if (!open && selectedLocalResource) {
            setSelectedLocalResource(null)
            return
          }
          if (!open) {
            setSelectedLocalAgent(null)
            setSelectedLocalResource(null)
          }
        }}>
        <DialogContent className="grid w-[calc(100%-2.5rem)] max-h-[84vh] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[646px]">
          {selectedLocalAgent ? (
            <>
              <DialogHeader className="border-border-subtle border-b px-6 py-5 pr-[63px] max-[640px]:px-[15px] max-[640px]:py-3 max-[640px]:pr-[55px]">
                <div className="flex items-start gap-3">
                  <CatalogAvatar
                    name={selectedLocalAgent.name}
                    colorKey={selectedLocalAgent.id}
                    iconUrl={selectedLocalAgent.avatarSrc}
                    className="size-13 rounded-2xl text-3xl"
                  />
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="break-words text-lg">{selectedLocalAgent.name}</DialogTitle>
                    <p className="mt-1 text-muted-foreground text-xs">
                      {/* 12-31 产品决策：本地工程师暂不展示版本，原「 · 当前 v{...}」段注释保留备查 */}
                      {t('workspace.resources.engineerOnlyLocal')}
                      {/* · 当前 v{getLocalEngineerVersion(selectedLocalAgent)}{' '} */}
                      {' · '}
                      {t('workspace.resources.engineerUpdatedAt', { date: formatDate(selectedLocalAgent.updatedAt) })}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isLocalEngineerEnabled(selectedLocalAgent)}
                    aria-label={
                      isLocalEngineerEnabled(selectedLocalAgent)
                        ? t('workspace.resources.engineerDisable')
                        : t('workspace.resources.engineerEnable')
                    }
                    className={`ml-auto inline-flex shrink-0 items-center gap-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                      isLocalEngineerEnabled(selectedLocalAgent) ? 'text-primary' : 'text-muted-foreground'
                    }`}
                    onClick={() =>
                      void handleLocalToggle(selectedLocalAgent, !isLocalEngineerEnabled(selectedLocalAgent))
                    }>
                    <span>
                      {isLocalEngineerEnabled(selectedLocalAgent)
                        ? t('workspace.resources.engineerEnabled')
                        : t('workspace.resources.engineerClosed', { defaultValue: '已关闭' })}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        isLocalEngineerEnabled(selectedLocalAgent) ? 'bg-primary' : 'bg-muted-foreground/40'
                      }`}>
                      <span
                        className={`size-3 rounded-full bg-background shadow-sm transition-[margin] ${
                          isLocalEngineerEnabled(selectedLocalAgent) ? 'ml-auto' : 'ml-0'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </DialogHeader>
              <div className="min-h-0 space-y-4 overflow-y-auto px-6 py-5">
                <p className="whitespace-pre-wrap text-sm leading-6">
                  {selectedLocalAgent.description || t('library.skill_detail.no_description')}
                </p>
                {!isLocalEngineerEnabled(selectedLocalAgent) ? (
                  <p className="rounded-xl bg-muted/40 px-3 py-3 text-muted-foreground text-sm leading-6">
                    {t('workspace.resources.engineerDisabledHint', {
                      defaultValue: '已关闭，开启后即可使用该工程师。技能与连接器状态保持不变。'
                    })}
                  </p>
                ) : null}
                {localPreflight && !localPreflight.canRun && !isEngineerDisabledOnly(localPreflight) ? (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                    <p className="font-medium text-destructive">{t('workspace.resources.engineerPreflightFailed')}</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
                      {localPreflight.blockedBy.map((item) => (
                        <li key={`${item.kind}:${String(item.id)}`}>{item.message || item.reason}</li>
                      ))}
                    </ul>
                    {localPreflight.blockedBy.some((item) => item.kind === 'mcp') ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2"
                        onClick={() => {
                          const connector = localPreflight.blockedBy.find((item) => item.kind === 'mcp')
                          openRoute('/app/skills-connectors', {
                            tab: 'connector',
                            ...(connector?.localResourceId ? { serverId: connector.localResourceId } : {})
                          })
                        }}>
                        {t('workspace.resources.engineerOpenConnectorSettings')}
                      </Button>
                    ) : null}
                    {localPreflight.blockedBy.some((item) => item.kind === 'skill') ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2 ml-2"
                        onClick={() => openRoute('/app/skills-connectors', { tab: 'skill' })}>
                        {t('workspace.resources.engineerOpenSkillSettings', { defaultValue: '去管理技能' })}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {selectedLocalAgent.instructions ? (
                  <details className="rounded-xl border border-border-subtle bg-muted/20 px-3 py-2.5 [&[open]>summary>svg]:rotate-90">
                    <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                      <FileText className="size-4 text-muted-foreground" />
                      <span>{t('workspace.resources.engineerRolePrompt', { defaultValue: '角色与身份提示词' })}</span>
                      <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform" />
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap border-border-subtle border-t pt-2 text-sm leading-6">
                      {selectedLocalAgent.instructions}
                    </p>
                  </details>
                ) : null}
                <section className="space-y-2">
                  <h3 className="flex items-center gap-2 font-medium text-sm">
                    <span>{t('workspace.resources.engineerGuideQuestions')}</span>
                    <span className="text-muted-foreground text-xs">
                      {getLocalEngineerGuideQuestions(selectedLocalAgent).length}
                    </span>
                  </h3>
                  {getLocalEngineerGuideQuestions(selectedLocalAgent).length > 0 ? (
                    <div className="space-y-2">
                      {getLocalEngineerGuideQuestions(selectedLocalAgent).map((question, index) => (
                        <div
                          key={`${question}-${index}`}
                          className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-muted/10 px-3 py-2.5 text-sm">
                          <span className="grid size-[22px] shrink-0 place-items-center rounded-[7px] bg-muted font-semibold text-muted-foreground text-xs">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 break-words leading-5">{question}</span>
                          {isLocalEngineerEnabled(selectedLocalAgent) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="min-h-[30px] shrink-0 px-3 text-xs"
                              disabled={localPreflight?.canRun === false}
                              onClick={() => {
                                setSelectedLocalAgent(null)
                                openEngineerTask(selectedLocalAgent.id, question)
                              }}>
                              {t('workspace.resources.engineerAsk', { defaultValue: '提问' })}
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">{t('workspace.resources.engineerNoGuideQuestions')}</p>
                  )}
                </section>
                <section className="space-y-2">
                  <h3 className="flex items-center gap-2 font-medium text-sm">
                    <span>{t('workspace.resources.engineerSkills')}</span>
                    <span className="text-muted-foreground text-xs">{visibleSelectedLocalSkills.length}</span>
                  </h3>
                  {visibleSelectedLocalSkills.length > 0 ? (
                    <div className="space-y-1.5">
                      {visibleSelectedLocalSkills.map((skill) => (
                        <button
                          type="button"
                          key={skill.id}
                          className="flex w-full items-center justify-between rounded-lg border border-border-subtle px-3 py-2 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                          onClick={() => setSelectedLocalResource({ kind: 'skill', source: 'local', resource: skill })}>
                          <span className="truncate">
                            {getSkillDisplayName(skill, i18n.resolvedLanguage ?? i18n.language)}
                          </span>
                          <Badge variant={skill.isEnabled ? 'secondary' : 'outline'}>
                            {skill.isEnabled ? 'v' + (skill.version || '—') : '已关闭'}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-border-subtle border-dashed bg-muted/20 px-3 py-2.5 text-muted-foreground text-sm">
                      {t('workspace.resources.engineerNoSkills', { defaultValue: '暂未配置技能' })}，可点击「
                      {t('common.edit')}」按需添加。
                    </p>
                  )}
                </section>
                <section className="space-y-2">
                  <h3 className="flex items-center gap-2 font-medium text-sm">
                    <span>{t('workspace.resources.engineerConnectors')}</span>
                    <span className="text-muted-foreground text-xs">{selectedLocalAgent.mcps?.length ?? 0}</span>
                  </h3>
                  {selectedLocalAgent.mcps?.length ? (
                    <div className="space-y-1.5">
                      {selectedLocalAgent.mcps.map((serverId) => {
                        const server = mcpServers.find((item) => item.id === serverId)
                        if (!server) {
                          return (
                            <div
                              key={serverId}
                              className="flex items-center justify-between rounded-lg border border-border-subtle px-3 py-2 text-sm">
                              <span className="truncate">{serverId}</span>
                              <Badge variant="outline">{t('workspace.resources.engineerResourceUnavailable')}</Badge>
                            </div>
                          )
                        }
                        const runtimeStatus = mcpRuntimeStatuses[server.id]
                        const runtimeState: McpRuntimeStatusState =
                          runtimeStatus?.state ?? (server.isActive ? 'unknown' : 'disabled')
                        return (
                          <button
                            type="button"
                            key={serverId}
                            className="flex w-full items-center justify-between rounded-lg border border-border-subtle px-3 py-2 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            onClick={() =>
                              setSelectedLocalResource({ kind: 'connector', source: 'local', resource: server })
                            }>
                            <span className="truncate">{server?.name ?? serverId}</span>
                            <Badge variant={server.isActive && server.isTrusted ? 'secondary' : 'outline'}>
                              {getMcpConnectorStatusLabel(server, runtimeState, runtimeStatus?.authorizing)}
                            </Badge>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-border-subtle border-dashed bg-muted/20 px-3 py-2.5 text-muted-foreground text-sm">
                      {t('workspace.resources.engineerNoConnectors', { defaultValue: '暂未配置连接器' })}，可点击「
                      {t('common.edit')}」按需添加。
                    </p>
                  )}
                </section>
              </div>
              <DialogFooter className="flex-row flex-wrap items-center justify-between border-border-subtle border-t px-6 py-4">
                <div className="flex flex-wrap items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openPersonalMemoryDialog(selectedLocalAgent.id)}>
                    {t('workspace.resources.engineerManageMemory')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedLocalAgent(null)
                      setSelectedLocalResource(null)
                      setLocalFormAgent(selectedLocalAgent)
                      setLocalFormOpen(true)
                    }}>
                    {t('common.edit')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setRemoveTarget({ agentId: selectedLocalAgent.id, official: false })}>
                    {t('common.delete')}
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  {localSkillUpdateCount > 0 ? (
                    <Button variant="outline" onClick={() => openRoute('/app/skills-connectors', { tab: 'skill' })}>
                      {t('workspace.resources.engineerUpdateSkills', {
                        defaultValue: '更新技能（{{count}}）',
                        count: localSkillUpdateCount
                      })}
                    </Button>
                  ) : null}
                  {isLocalEngineerEnabled(selectedLocalAgent) ? (
                    <Button
                      disabled={localPreflight?.canRun === false}
                      onClick={() => {
                        setSelectedLocalAgent(null)
                        setSelectedLocalResource(null)
                        openEngineerTask(selectedLocalAgent.id)
                      }}>
                      {t('workspace.resources.engineerUse')}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => void handleLocalToggle(selectedLocalAgent, true)}
                      loading={false}
                      disabled={false}>
                      {t('workspace.resources.engineerEnableEngineer', { defaultValue: '开启工程师' })}
                    </Button>
                  )}
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <EngineerResourceDetailDialog
        target={selectedLocalResource}
        onOpenConnectorSettings={(serverId) => {
          setSelectedLocalResource(null)
          setSelectedLocalAgent(null)
          openConnectorSettings(serverId)
        }}
        onConnectConnector={(server) => {
          const agentId = selectedLocalAgent?.id
          if (!agentId) return
          setSelectedLocalResource(null)
          setSelectedLocalAgent(null)
          setConnectError(null)
          setConnectQueue({ agentId, servers: [server], index: 0, reason: 'update', direct: true })
        }}
        onOpenSkillSettings={() => openRoute('/app/skills-connectors', { tab: 'skill' })}
        mcpRuntimeStatuses={mcpRuntimeStatuses}
        onDisconnectConnector={(server) => queueConnectorAction('disconnect', server)}
        onRevokeConnector={(server) => queueConnectorAction('revoke', server)}
        onOpenChange={(open) => {
          if (!open) setSelectedLocalResource(null)
        }}
      />

      <EngineerRecruitDialog
        open={Boolean(recruitTarget)}
        detail={recruitTarget?.detail ?? null}
        question={recruitTarget?.question}
        skillStatuses={recruitSkillStatuses}
        connectorStatuses={recruitConnectorStatuses}
        busy={Boolean(recruitTarget && busyId === recruitTarget.detail.id)}
        onRecheck={() => {
          if (!recruitTarget) return
          const target = recruitTarget
          void catalog.detail(target.detail.id).then(
            (latest) => setRecruitTarget((current) => (current === target ? { ...target, detail: latest } : current)),
            (cause) => toast.error(cause instanceof Error ? cause.message : String(cause))
          )
        }}
        onOpenChange={(open) => !open && !busyId && setRecruitTarget(null)}
        onConfirm={(mode: EngineerRecruitMode) => void confirmRecruit(mode === 'connect')}
        onConnectorAction={(_connector, _action, preparation) => {
          if (!preparation.localResourceId) {
            void confirmRecruit(true)
            return
          }
          openRoute('/app/skills-connectors', {
            tab: 'connector',
            serverId: preparation.localResourceId
          })
        }}
      />

      <EngineerConnectionQueueDialog
        queue={connectQueue}
        busy={connectBusy}
        error={connectError}
        onOpenChange={(open) => {
          if (!open && (!connectBusy || connectQueue?.direct)) closeConnectorQueue()
        }}
        onConnect={() => void connectCurrentConnector()}
        onSkip={() => void skipCurrentConnector()}
        onCancelAuthorization={(server) => {
          // 对齐原型 processing 弹窗：取消时中止后台授权等待，而不是让流程继续跑到回调。
          void ipcApi
            .request('mcp.server.cancel_authorization', { serverId: server.id })
            .catch((error) => logger.warn('Failed to cancel MCP authorization', { error }))
        }}
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title={t(
          removeTarget?.official
            ? 'workspace.resources.engineerRemoveConfirmTitle'
            : 'workspace.resources.engineerDeleteConfirmTitle'
        )}
        description={t(
          removeTarget?.official
            ? 'workspace.resources.engineerRemoveConfirmDescription'
            : 'workspace.resources.engineerDeleteConfirmDescription'
        )}
        confirmText={t(
          removeTarget?.official
            ? 'workspace.resources.engineerRemoveConfirm'
            : 'workspace.resources.engineerDeleteConfirm'
        )}
        cancelText={t('common.cancel')}
        destructive
        onConfirm={confirmRemove}
      />

      <ConfirmDialog
        open={Boolean(connectorAction)}
        onOpenChange={(open) => !open && setConnectorAction(null)}
        title={t(
          connectorAction?.kind === 'disconnect'
            ? 'workspace.resources.engineerDisconnectConnectorTitle'
            : 'workspace.resources.engineerRevokeAuthorizationTitle',
          {
            defaultValue: connectorAction?.kind === 'disconnect' ? '断开连接器' : '撤销个人授权'
          }
        )}
        description={t(
          connectorAction?.kind === 'disconnect'
            ? 'workspace.resources.engineerDisconnectConnectorDescription'
            : 'workspace.resources.engineerRevokeAuthorizationDescription',
          {
            defaultValue:
              connectorAction?.kind === 'disconnect'
                ? '断开后可以再次连接。'
                : '撤销后保留连接器配置，并回到待授权状态。'
          }
        )}
        confirmText={t('common.confirm')}
        cancelText={t('common.cancel')}
        destructive={connectorAction?.kind !== 'disconnect'}
        onConfirm={confirmConnectorAction}
      />

      <EngineerLocalFormDialog
        open={localFormOpen}
        mode={localFormAgent ? 'edit' : 'create'}
        initialValues={localFormInitialValues}
        isSubmitting={localFormSubmitting}
        onOpenChange={(open) => {
          setLocalFormOpen(open)
          if (!open) setLocalFormAgent(null)
        }}
        onSubmit={handleLocalFormSubmit}
      />
    </div>
  )
}
