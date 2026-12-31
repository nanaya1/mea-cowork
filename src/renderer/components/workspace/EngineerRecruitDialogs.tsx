import {
  Brain,
  ChevronRight,
  Hammer,
  Info,
  Link as LinkIcon,
  Plus,
  Power,
  RefreshCw,
  Sparkles,
  Trash2,
  UsersRound
} from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spinner
} from '@cherrystudio/ui'
import { CatalogAvatar } from '@renderer/components/resourceCatalog/CatalogCard'
import {
  EngineerResourceDetailDialog,
  type EngineerConnectorLocalState,
  type EngineerResourceDetailTarget
} from '@renderer/components/workspace/EngineerResourceDetailDialog'
import { useSharedCacheValue } from '@renderer/data/hooks/useCache'
import type { McpServer } from '@shared/data/types/mcpServer'
import type {
  EngineerConnector,
  EngineerDetail,
  EngineerPreflightResult,
  EngineerSkill
} from '@shared/data/types/officialEngineer'

import { EngineerAvatar } from './EngineerAvatar'

export type EngineerRecruitMode = 'connect' | 'later'

export type EngineerConnectionQueueReason = 'recruit' | 'update'

export type EngineerConnectionQueue = {
  agentId: string
  question?: string
  reason?: EngineerConnectionQueueReason
  servers: McpServer[]
  index: number
  direct?: boolean
}

/** Local state of the locked Skill package required by an official engineer. */
export type EngineerRecruitSkillCacheStatus =
  | 'cached'
  | 'downloading'
  | 'missing'
  | 'outdated'
  | 'unavailable'
  | 'disabled'
  | 'error'
  | 'unknown'

/** Local state of an MCP connector required by an official engineer. */
export type EngineerRecruitConnectorStatus =
  | 'connected'
  | 'authorized'
  | 'not_connected'
  | 'not_authorized'
  | 'connecting'
  | 'not_installed'
  | 'unavailable'
  | 'disabled'
  | 'error'
  | 'unknown'

export type EngineerRecruitSkillPreparation = {
  status?: EngineerRecruitSkillCacheStatus
  /** Version currently stored in the local Skill cache, when available. */
  localVersion?: string
  detail?: string
}

export type EngineerRecruitConnectorPreparation = {
  status?: EngineerRecruitConnectorStatus
  /** Local MCP server id. It is passed back through the action callback context. */
  localResourceId?: string
  detail?: string
  /** Optional local server snapshot used to derive status when status is omitted. */
  server?: Pick<McpServer, 'id' | 'isActive' | 'isTrusted'>
}

export type EngineerConnectorPreparationAction = 'connect' | 'authorize'

export type EngineerRecruitDialogProps = {
  onRecheck?: () => void
  open: boolean
  detail: EngineerDetail | null
  question?: string
  busy?: boolean
  /** Keyed by official Skill id. Missing entries intentionally render as “待检查”. */
  skillStatuses?: Readonly<Record<number, EngineerRecruitSkillPreparation>>
  /** Keyed by official connector id. A local server snapshot may be supplied per entry. */
  connectorStatuses?: Readonly<Record<number, EngineerRecruitConnectorPreparation>>
  onOpenChange: (open: boolean) => void
  onConfirm: (mode: EngineerRecruitMode) => void
  /** Called by “去连接” / “去授权” in the preparation checklist. */
  onConnectorAction?: (
    connector: EngineerConnector,
    action: EngineerConnectorPreparationAction,
    preparation: EngineerRecruitConnectorPreparation
  ) => void
}

export function getEngineerRecruitSkillCacheStatus(
  preparation?: EngineerRecruitSkillPreparation
): EngineerRecruitSkillCacheStatus {
  return preparation?.status ?? 'unknown'
}

export function getEngineerRecruitSkillCacheLabel(status: EngineerRecruitSkillCacheStatus): string {
  switch (status) {
    case 'cached':
      return '已缓存'
    case 'downloading':
      return '下载中'
    case 'missing':
      return '待下载'
    case 'outdated':
      return '待更新'
    case 'unavailable':
      return '不可用'
    case 'disabled':
      return '已禁用'
    case 'error':
      return '缓存异常'
    default:
      return '待检查'
  }
}

export function getEngineerRecruitConnectorStatus(
  preparation?: EngineerRecruitConnectorPreparation
): EngineerRecruitConnectorStatus {
  if (preparation?.status) return preparation.status
  const server = preparation?.server
  if (!server) return 'unknown'
  if (server.isActive && server.isTrusted === true) return 'connected'
  if (server.isActive) return 'not_authorized'
  return 'not_connected'
}

export function getEngineerRecruitConnectorStatusLabel(status: EngineerRecruitConnectorStatus): string {
  switch (status) {
    case 'connected':
      return '已连接'
    case 'authorized':
      return '已授权'
    case 'not_connected':
      return '未连接'
    case 'not_authorized':
      return '待授权'
    case 'connecting':
      return '连接中'
    case 'error':
      return '连接失败'
    case 'not_installed':
      return '待招募后安装'
    case 'unavailable':
      return '不可用'
    case 'disabled':
      return '已禁用'
    default:
      return '待检查'
  }
}

export function getEngineerRecruitConnectorAction(
  status: EngineerRecruitConnectorStatus
): EngineerConnectorPreparationAction | undefined {
  if (status === 'not_authorized') return 'authorize'
  if (status === 'not_connected' || status === 'not_installed' || status === 'error') return 'connect'
  return undefined
}

type EngineerDetailDialogProps = {
  open: boolean
  detail: EngineerDetail | null
  loading?: boolean
  recruited?: boolean
  enabled?: boolean
  updateAvailable?: boolean
  currentVersion?: string
  latestVersion?: string
  preflight?: EngineerPreflightResult | null
  skillCache?: Readonly<Record<number, { localVersion?: string; outdated?: boolean }>>
  updatingSkillId?: number | null
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onRecruit: () => void
  onUse?: () => void
  onToggle?: (enabled: boolean) => void
  onUpdate?: () => void
  onRepair?: () => void
  onUpdateSkill?: (skill: EngineerSkill) => void
  onGuideAction?: (question: string) => void
  onOpenConnectorSettings?: (localResourceId?: string) => void
  officialConnectorStates?: Readonly<Record<number, EngineerConnectorLocalState>>
  onDisconnectConnector?: (server: McpServer) => void
  onRevokeConnector?: (server: McpServer) => void
  onManageMemory?: () => void
  onRemove?: () => void
}

type EngineerAssetTarget = Extract<EngineerResourceDetailTarget, { source: 'official' }>

function isEngineerDisabledOnly(preflight: EngineerPreflightResult | null | undefined) {
  return Boolean(
    preflight &&
    !preflight.canRun &&
    preflight.blockedBy.length === 1 &&
    preflight.blockedBy[0]?.kind === 'engineer' &&
    preflight.blockedBy[0]?.reason === 'disabled'
  )
}

export function EngineerDetailDialog({
  open,
  detail,
  loading = false,
  recruited = false,
  enabled = true,
  updateAvailable = false,
  currentVersion,
  latestVersion,
  preflight,
  skillCache,
  updatingSkillId = null,
  busy = false,
  onOpenChange,
  onRecruit,
  onUse,
  onToggle,
  onUpdate,
  onRepair,
  onUpdateSkill,
  onGuideAction,
  onOpenConnectorSettings,
  officialConnectorStates,
  onDisconnectConnector,
  onRevokeConnector,
  onManageMemory,
  onRemove
}: EngineerDetailDialogProps) {
  const { t } = useTranslation()
  const [updateConfirmOpen, setUpdateConfirmOpen] = useState(false)
  const [assetTarget, setAssetTarget] = useState<EngineerAssetTarget | null>(null)
  const requestUpdate = () => setUpdateConfirmOpen(true)
  const confirmUpdate = () => {
    setUpdateConfirmOpen(false)
    onUpdate?.()
  }
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && assetTarget) {
            setAssetTarget(null)
            return
          }
          onOpenChange(nextOpen)
        }}>
        <DialogContent className="grid w-[calc(100%-2.5rem)] max-h-[84vh] sm:max-w-[646px] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 [&_[data-slot=dialog-close]]:top-[15px] [&_[data-slot=dialog-close]]:right-[23px] [&_[data-slot=dialog-close]]:flex [&_[data-slot=dialog-close]]:size-[31px] [&_[data-slot=dialog-close]]:items-center [&_[data-slot=dialog-close]]:justify-center max-[640px]:[&_[data-slot=dialog-close]]:right-[15px]">
          {detail || loading ? (
            <>
              <DialogHeader className="min-h-[60px] flex-row items-center justify-between gap-[9px] border-border-subtle border-b px-[23px] py-[15px] pr-[63px] text-left max-[640px]:px-[15px] max-[640px]:py-3 max-[640px]:pr-[55px]">
                <DialogTitle className="min-w-0 flex-1 break-words text-[18px] leading-6">
                  {t('workspace.resources.engineerDetailTitle', { defaultValue: '工程师详情' })}
                </DialogTitle>
              </DialogHeader>
              {loading ? (
                <div className="flex min-h-0 items-center justify-center px-6 py-12">
                  <Spinner text={t('common.loading')} />
                </div>
              ) : detail ? (
                <div className="min-h-0 space-y-5 overflow-y-auto px-6 py-5">
                  <div className="flex items-start gap-[13px] pb-[9px]">
                    <EngineerAvatar
                      fileCode={detail.iconFileCode}
                      name={detail.name}
                      colorKey={detail.avatarKey ?? String(detail.id)}
                      className="size-[52px] rounded-[15px] text-[30px]"
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="break-words font-semibold text-[20px] leading-7">{detail.name}</h2>
                      <p className="mt-0.5 text-muted-foreground text-xs leading-5">
                        {t('workspace.resources.engineerOfficialLocal')} · 当前 v{currentVersion ?? detail.version} ·{' '}
                        {t('workspace.resources.engineerUpdatedAt', { date: detail.publishedAt?.slice(0, 10) || '—' })}
                      </p>
                    </div>
                    {recruited && onToggle ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={
                          enabled ? t('workspace.resources.engineerDisable') : t('workspace.resources.engineerEnable')
                        }
                        className={`ml-auto inline-flex shrink-0 items-center gap-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50 ${
                          enabled ? 'text-primary' : 'text-muted-foreground'
                        }`}
                        disabled={busy}
                        onClick={() => onToggle(!enabled)}>
                        <span>
                          {enabled
                            ? t('workspace.resources.engineerEnabled')
                            : t('workspace.resources.engineerClosed', { defaultValue: '已关闭' })}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                            enabled ? 'bg-primary' : 'bg-muted-foreground/40'
                          }`}>
                          <span
                            className={`size-3 rounded-full bg-background shadow-sm transition-[margin] ${
                              enabled ? 'ml-auto' : 'ml-0'
                            }`}
                          />
                        </span>
                      </button>
                    ) : null}
                  </div>
                  {recruited && !enabled ? (
                    <p className="rounded-xl bg-muted/40 px-3 py-3 text-muted-foreground text-sm leading-6">
                      {t('workspace.resources.engineerDisabledHint', {
                        defaultValue: '已关闭，开启后即可使用该工程师。技能与连接器状态保持不变。'
                      })}
                    </p>
                  ) : null}
                  {recruited && updateAvailable ? (
                    <div className="flex items-start gap-2 rounded-[9px] bg-[#eaf7f3] px-3.5 py-3 text-[#0b6458] text-[13px] leading-6">
                      <RefreshCw className="mt-1 size-3.5 shrink-0" />
                      <p className="min-w-0 flex-1">
                        {t('workspace.resources.engineerUpdateBanner', {
                          defaultValue:
                            '平台已发布新版本 v{{newVersion}}（当前使用 v{{oldVersion}}），包含更新配置或新技能。',
                          oldVersion: currentVersion ?? '—',
                          newVersion: latestVersion ?? detail.version
                        })}
                        <Button
                          variant="link"
                          size="sm"
                          className="ml-1 h-auto px-0 align-baseline text-primary text-[13px]"
                          disabled={busy}
                          onClick={requestUpdate}>
                          {t('workspace.resources.engineerViewAndUpdate', { defaultValue: '查看并更新' })}
                        </Button>
                      </p>
                    </div>
                  ) : null}
                  {preflight && !preflight.canRun && !isEngineerDisabledOnly(preflight) ? (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                      <p className="font-medium text-destructive">{t('workspace.resources.engineerPreflightFailed')}</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
                        {preflight.blockedBy.map((item) => (
                          <li key={item.kind + ':' + item.id}>{item.message || item.reason}</li>
                        ))}
                      </ul>
                      {preflight.blockedBy.some((item) => item.kind === 'mcp' && item.reason !== 'platform_disabled') &&
                      onOpenConnectorSettings ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-2"
                          onClick={() => {
                            const connector = preflight.blockedBy.find(
                              (item) => item.kind === 'mcp' && item.localResourceId
                            )
                            onOpenConnectorSettings(connector?.localResourceId ?? undefined)
                          }}>
                          {t('workspace.resources.engineerOpenConnectorSettings')}
                        </Button>
                      ) : null}
                      {preflight.blockedBy.map((item) => {
                        const resource =
                          item.kind === 'skill'
                            ? detail.skills.find((skill) => skill.id === item.id)
                            : detail.connectors.find((connector) => connector.id === item.id)
                        if (!resource) return null
                        return (
                          <Button
                            key={`resource-status:${item.kind}:${item.id}`}
                            variant="outline"
                            size="sm"
                            className="mt-2 ml-2"
                            onClick={() =>
                              setAssetTarget({
                                kind: item.kind === 'skill' ? 'skill' : 'connector',
                                source: 'official',
                                resource
                              } as EngineerAssetTarget)
                            }>
                            {t('workspace.resources.engineerViewResourceStatus', {
                              defaultValue: '查看资源状态'
                            })}
                          </Button>
                        )
                      })}
                    </div>
                  ) : null}
                  <p className="whitespace-pre-wrap text-sm leading-6">{detail.description}</p>
                  <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
                    <UsersRound className="size-3.5" />
                    {detail.recruitCount} {t('workspace.resources.engineerRecruitCount')}
                  </p>
                  {recruited && !enabled ? (
                    <div className="flex items-start gap-2 text-muted-foreground text-[13px] leading-6">
                      <Info className="mt-1 size-3.5 shrink-0" />
                      <span>
                        {t('workspace.resources.engineerDisabledHint', {
                          defaultValue: '已关闭，开启后即可使用该工程师。技能与连接器状态保持不变。'
                        })}
                      </span>
                    </div>
                  ) : null}
                  {detail.guideQuestions.length > 0 ? (
                    <section className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-medium text-[15px]">{t('workspace.resources.engineerGuideQuestions')}</h4>
                        <span className="font-medium text-muted-foreground text-xs">
                          {detail.guideQuestions.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {detail.guideQuestions.map((question, index) => (
                          <div
                            key={`${question}-${index}`}
                            className="flex items-center gap-2.5 rounded-xl border border-[#dee7ea] bg-gradient-to-br from-[#f8fbfb] to-[#fdfefe] px-3.5 py-[11px] text-sm leading-[1.5]">
                            <span className="grid size-[22px] shrink-0 place-items-center rounded-[7px] bg-[#e6f4f0] font-semibold text-[#0e7262] text-xs">
                              {index + 1}
                            </span>
                            <span className="min-w-0 flex-1 text-[#1d333c] text-sm leading-[1.5]">{question}</span>
                            {recruited && !enabled ? null : (
                              <Button
                                size="sm"
                                variant="outline"
                                className={`min-h-[30px] shrink-0 px-[13px] text-xs ${
                                  recruited
                                    ? 'border-transparent bg-[#e2f4ef] text-[#006c59] hover:bg-primary hover:text-white'
                                    : 'border-[#cce1dd] text-primary hover:bg-[#e2f4ef]'
                                }`}
                                onClick={() => (onGuideAction ? onGuideAction(question) : onRecruit())}>
                                {recruited ? <Sparkles className="size-3.5" /> : null}
                                {recruited
                                  ? t('workspace.resources.engineerAsk', { defaultValue: '提问' })
                                  : t('workspace.resources.engineerRecruitAndAsk', { defaultValue: '招募并提问' })}
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}
                  <div className="space-y-4">
                    {detail.skills.length > 0 ? (
                      <EngineerDetailAssetGroup
                        title={t('workspace.resources.engineerSkills')}
                        count={detail.skills.length}>
                        {detail.skills.map((skill) => (
                          <button
                            type="button"
                            key={`${skill.id}:${skill.version}`}
                            className="flex w-full items-center gap-2.5 px-3.5 py-[11px] text-left text-sm transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                            onClick={() => setAssetTarget({ kind: 'skill', source: 'official', resource: skill })}
                            aria-label={`${t('workspace.resources.engineerSkills')}：${skill.displayName || skill.name}`}>
                            <EngineerAssetIcon kind="skill" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-[14px]">{skill.displayName || skill.name}</p>
                              <p className="mt-0.5 truncate text-muted-foreground text-xs">
                                {skill.categories?.[0]?.name || '技能'} ·{' '}
                                {skillCache?.[skill.id]?.localVersion
                                  ? `本机 v${skillCache[skill.id]?.localVersion}`
                                  : '缺失时下载'}
                              </p>
                            </div>
                            <EngineerAssetStatus
                              label={
                                skillCache?.[skill.id]?.outdated
                                  ? `${t('workspace.resources.engineerSkillUpdateAvailable', { defaultValue: '待更新' })}${skillCache[skill.id]?.localVersion ? ` · ${t('workspace.resources.engineerLocalVersion', { defaultValue: '本地 v{{version}}', version: skillCache[skill.id]?.localVersion })}` : ''}`
                                  : skillCache?.[skill.id]?.localVersion
                                    ? t('workspace.resources.engineerSkillCached', {
                                        defaultValue: '已缓存 v{{version}}',
                                        version: skillCache[skill.id].localVersion
                                      })
                                    : skill.status === 'active'
                                      ? '随招募自动缓存'
                                      : skill.statusReason || skill.offlineReason || skill.status
                              }
                              active={skill.status === 'active' && !skillCache?.[skill.id]?.outdated}
                            />
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                          </button>
                        ))}
                      </EngineerDetailAssetGroup>
                    ) : null}
                    {detail.connectors.length > 0 ? (
                      <EngineerDetailAssetGroup
                        title={t('workspace.resources.engineerConnectors')}
                        count={detail.connectors.length}>
                        {detail.connectors.map((connector) => (
                          <button
                            type="button"
                            key={`${connector.id}:${connector.version}`}
                            className="flex w-full items-center gap-2.5 px-3.5 py-[11px] text-left text-sm transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                            onClick={() =>
                              setAssetTarget({ kind: 'connector', source: 'official', resource: connector })
                            }
                            aria-label={`${t('workspace.resources.engineerConnectors')}：${connector.displayName || connector.name}`}>
                            <EngineerAssetIcon kind="connector" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-[14px]">
                                {connector.displayName || connector.name}
                              </p>
                              <p className="mt-0.5 truncate text-muted-foreground text-xs">
                                {connector.description || connector.transportType}
                              </p>
                            </div>
                            <EngineerAssetStatus
                              label={
                                connector.status === 'active'
                                  ? t('workspace.resources.engineerConnectorStatusDisconnected', {
                                      defaultValue: '未连接'
                                    })
                                  : connector.statusReason ||
                                    connector.offlineReason ||
                                    engineerStatusLabel(connector.status)
                              }
                              active={connector.status === 'active'}
                            />
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                          </button>
                        ))}
                      </EngineerDetailAssetGroup>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {!loading && detail ? (
                <DialogFooter className="min-h-[60px] flex-row flex-wrap items-center justify-between gap-[9px] border-border-subtle border-t px-[23px] py-[15px]">
                  <div className="flex items-center gap-1">
                    {recruited && onRepair ? (
                      <Button variant="outline" size="sm" disabled={busy} onClick={onRepair}>
                        修复资源
                      </Button>
                    ) : null}
                    {recruited && onManageMemory ? (
                      <Button variant="ghost" size="sm" onClick={onManageMemory}>
                        <Brain className="size-4" />
                        {t('workspace.resources.engineerManageMemory')}
                      </Button>
                    ) : null}
                    {recruited && onRemove ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={onRemove}>
                        <Trash2 className="size-4" />
                        {t('workspace.resources.engineerRemove')}
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {recruited ? (
                      updateAvailable ? (
                        <Button loading={busy} disabled={busy} onClick={requestUpdate}>
                          <RefreshCw className="size-4" />
                          {t('workspace.resources.engineerUpdateToVersion', {
                            defaultValue: '更新至 v{{version}}',
                            version: detail.version
                          })}
                        </Button>
                      ) : null
                    ) : null}
                    {recruited ? (
                      !enabled && onToggle ? (
                        <Button loading={busy} disabled={busy} onClick={() => onToggle(true)}>
                          <Power className="size-4" />
                          {t('workspace.resources.engineerEnableEngineer', { defaultValue: '开启工程师' })}
                        </Button>
                      ) : (
                        <Button loading={busy} disabled={busy || !onUse} onClick={onUse}>
                          <Sparkles className="size-4" />
                          {t('workspace.resources.engineerUseEngineer', { defaultValue: '使用工程师' })}
                        </Button>
                      )
                    ) : (
                      <Button
                        loading={busy}
                        disabled={busy}
                        className="bg-foreground text-background hover:bg-foreground/90"
                        onClick={onRecruit}>
                        <Plus className="size-4" />
                        {t('workspace.resources.engineerRecruitEngineer', { defaultValue: '招募工程师' })}
                      </Button>
                    )}
                  </div>
                </DialogFooter>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <EngineerResourceDetailDialog
        target={assetTarget}
        skillCache={skillCache}
        updatingSkillId={updatingSkillId}
        onUpdateSkill={onUpdateSkill}
        onOpenConnectorSettings={onOpenConnectorSettings}
        officialConnectorStates={officialConnectorStates}
        onDisconnectConnector={onDisconnectConnector}
        onRevokeConnector={onRevokeConnector}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setAssetTarget(null)
        }}
      />
      {detail ? (
        <EngineerUpdateDialog
          open={updateConfirmOpen}
          detail={detail}
          currentVersion={currentVersion}
          busy={busy}
          preflight={preflight}
          onOpenChange={setUpdateConfirmOpen}
          onConfirm={confirmUpdate}
        />
      ) : null}
    </>
  )
}

type EngineerUpdateDialogProps = {
  open: boolean
  detail: EngineerDetail
  currentVersion?: string
  busy?: boolean
  preflight?: EngineerPreflightResult | null
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

function EngineerUpdateDialog({
  open,
  detail,
  currentVersion,
  busy = false,
  preflight,
  onOpenChange,
  onConfirm
}: EngineerUpdateDialogProps) {
  const { t } = useTranslation()
  const changes = detail.changeNote
    ?.split(/\r?\n/)
    .map((change) => change.trim())
    .filter(Boolean)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[84vh] w-[calc(100%-2.5rem)] overflow-hidden p-0 sm:max-w-[580px]">
        <DialogHeader className="border-border-subtle border-b px-6 py-5">
          <DialogTitle>
            {t('workspace.resources.engineerUpdateDialogTitle', { defaultValue: '更新工程师' })}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto px-6 py-5">
          <div className="flex items-center gap-3">
            <EngineerAvatar
              fileCode={detail.iconFileCode}
              name={detail.name}
              colorKey={detail.avatarKey ?? String(detail.id)}
              className="size-[52px] rounded-[15px] text-[30px]"
            />
            <div className="min-w-0 flex-1">
              <h2 className="break-words font-semibold text-lg">{detail.name}</h2>
              <p className="mt-1 text-muted-foreground text-xs">
                v{currentVersion ?? '—'} → v{detail.version} · {t('workspace.resources.engineerOfficialLocal')}
              </p>
            </div>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-6">{detail.description}</p>
          {changes?.length ? (
            <section>
              <h4 className="mb-2 font-medium text-sm">
                {t('workspace.resources.engineerUpdateChanges', { defaultValue: '本次更新内容' })}
              </h4>
              <ul className="list-disc space-y-1 rounded-xl bg-muted/40 px-5 py-3 text-muted-foreground text-sm">
                {changes.map((change, index) => (
                  <li key={`${change}-${index}`}>{change}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="overflow-hidden rounded-xl border border-border-subtle bg-background">
            <div className="flex items-center justify-between gap-3 border-border-subtle border-b bg-muted/30 px-3.5 py-2.5">
              <p className="font-medium text-sm">
                {t('workspace.resources.engineerUpdatePreflight', { defaultValue: '依赖更新与缓存检查' })}
              </p>
              <span className="shrink-0 text-muted-foreground text-xs">
                {detail.skills.length > 0
                  ? t('workspace.resources.engineerUpdateSkillCache', {
                      defaultValue: '需同步 {{count}} 项技能',
                      count: detail.skills.length
                    })
                  : t('workspace.resources.engineerNoAssets')}
              </span>
            </div>
            {detail.skills.length > 0 ? (
              <div className="divide-y divide-border-subtle">
                {detail.skills.map((skill) => (
                  <div key={`${skill.id}:${skill.version}`} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                    <Hammer className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{skill.displayName || skill.name}</p>
                      <p className="mt-0.5 text-muted-foreground text-xs">
                        {t('workspace.resources.engineerReuseInstalledSkill', {
                          defaultValue: '本机已有则复用，缺少时下载'
                        })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            {detail.connectors.length > 0 ? (
              <div className="border-border-subtle border-t px-3.5 py-2.5">
                <p className="mb-2 font-medium text-xs">
                  {t('workspace.resources.engineerConnectors')} · {detail.connectors.length}
                </p>
                <div className="space-y-1.5 text-sm">
                  {detail.connectors.map((connector) => (
                    <div key={`${connector.id}:${connector.version}`} className="flex items-center gap-2">
                      <LinkIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{connector.displayName || connector.name}</span>
                      <span className="shrink-0 text-muted-foreground text-xs">当前连接配置</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {preflight && !preflight.canRun && !isEngineerDisabledOnly(preflight) ? (
              <p className="border-border-subtle border-t bg-destructive/5 px-3.5 py-2.5 text-destructive text-xs">
                {preflight.blockedBy.map((item) => item.message || item.reason).join('；')}
              </p>
            ) : null}
          </section>
          <p className="rounded-xl bg-muted/40 px-3.5 py-3 text-muted-foreground text-sm leading-6">
            {t('workspace.resources.engineerUpdateKeepState', {
              defaultValue: '更新会保留当前开关状态、个人记忆与历史任务记录。'
            })}
          </p>
        </div>
        <DialogFooter className="border-border-subtle border-t px-6 py-4">
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} disabled={busy} onClick={onConfirm}>
            <RefreshCw className="size-4" />
            {t('workspace.resources.engineerConfirmUpdate', { defaultValue: '确认更新' })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EngineerDetailAssetGroup({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-1.5">
        <h4 className="font-medium text-[15px]">{title}</h4>
        <span className="font-medium text-muted-foreground text-xs">{count}</span>
      </div>
      <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-background">
        {children}
      </div>
    </section>
  )
}

function EngineerAssetIcon({ kind }: { kind: 'skill' | 'connector' }) {
  const Icon = kind === 'skill' ? Hammer : LinkIcon
  return (
    <span
      className={`grid size-[35px] shrink-0 place-items-center rounded-[10px] ${
        kind === 'skill' ? 'bg-[#e6edff] text-[#4564ff]' : 'bg-[#ffe8d6] text-[#c26126]'
      }`}>
      <Icon className="size-5" />
    </span>
  )
}

function engineerStatusLabel(status: string): string {
  switch (status) {
    case 'active':
      return '可用'
    case 'disabled':
      return '已停用'
    case 'pending':
      return '待处理'
    case 'offline':
      return '离线'
    case 'error':
      return '异常'
    default:
      return status
  }
}

function EngineerAssetStatus({ label, active }: { label: string; active: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 text-xs ${active ? 'text-muted-foreground' : 'text-warning-foreground'}`}>
      <span className={`size-1.5 rounded-full ${active ? 'bg-muted-foreground/70' : 'bg-warning-foreground'}`} />
      {label}
    </span>
  )
}

export function EngineerRecruitDialog({
  open,
  detail,
  question,
  busy = false,
  skillStatuses,
  connectorStatuses,
  onOpenChange,
  onConfirm,
  onRecheck,
  onConnectorAction
}: EngineerRecruitDialogProps) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[min(580px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-[580px]">
        {detail ? (
          <>
            <DialogHeader className="shrink-0 border-border-subtle border-b px-6 py-4">
              <div className="flex items-start gap-3">
                <EngineerAvatar
                  fileCode={detail.iconFileCode}
                  name={detail.name}
                  colorKey={String(detail.id)}
                  className="size-12 rounded-2xl text-2xl"
                />
                <div className="min-w-0 flex-1">
                  <DialogTitle className="text-lg">
                    {t('workspace.resources.engineerRecruitDialogTitle', { defaultValue: '招募工程师' })}
                  </DialogTitle>
                  <p className="mt-1 truncate font-medium text-sm">{detail.name}</p>
                  <p className="mt-1 text-muted-foreground text-xs">
                    v{detail.version} · {t('workspace.resources.engineerOfficialLocal')}
                  </p>
                </div>
              </div>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <div className="space-y-4">
                <p className="whitespace-pre-wrap text-sm leading-6">{detail.description}</p>
                {detail.canRecruit === false ? (
                  <div role="alert" className="rounded-lg border border-warning-foreground/25 px-3 py-2 text-sm">
                    <p className="font-medium text-warning-foreground">工程师暂时无法招募</p>
                    {detail.blockedBy?.length ? (
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {detail.blockedBy.map((item) => (
                          <li key={`${item.kind}:${item.id}`}>{item.message ?? '部分依赖不可用，请联系企业管理员'}</li>
                        ))}
                      </ul>
                    ) : null}
                    {onRecheck ? (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={onRecheck}>
                        重新检查
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <Stat count={detail.guideQuestions.length} label={t('workspace.resources.engineerGuideQuestions')} />
                  <Stat count={detail.skills.length} label={t('workspace.resources.engineerSkills')} />
                  <Stat count={detail.connectors.length} label={t('workspace.resources.engineerConnectors')} />
                </div>
                {detail.skills.length > 0 || detail.connectors.length > 0 ? (
                  <section className="space-y-3 rounded-xl border border-border-subtle bg-muted/20 px-3.5 py-3">
                    <p className="font-medium text-sm">
                      {t('workspace.resources.engineerRecruitPreparation', { defaultValue: '招募准备清单' })}
                    </p>
                    {detail.skills.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-muted-foreground text-xs">
                          {t('workspace.resources.engineerSkills', { defaultValue: '技能' })}
                        </p>
                        {detail.skills.map((skill) => {
                          const preparation = skillStatuses?.[skill.id]
                          const status = getEngineerRecruitSkillCacheStatus(preparation)
                          const statusLabel = getEngineerRecruitSkillCacheLabel(status)
                          return (
                            <div
                              key={`${skill.id}:${skill.version}`}
                              className="flex min-w-0 items-center gap-2 rounded-lg border border-border-subtle bg-background px-3 py-2 text-sm">
                              <Hammer className="size-4 shrink-0 text-muted-foreground" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">{skill.displayName || skill.name}</p>
                                <p className="mt-0.5 text-muted-foreground text-xs">
                                  {preparation?.localVersion ? '复用已安装技能' : '首次使用时按当前详情下载'}
                                  {preparation?.localVersion
                                    ? ` · ${t('workspace.resources.engineerRecruitLocalVersion', {
                                        defaultValue: '本地 v{{version}}',
                                        version: preparation.localVersion
                                      })}`
                                    : ''}
                                </p>
                                {preparation?.detail ? (
                                  <p className="mt-0.5 truncate text-muted-foreground text-[11px]">
                                    {preparation.detail}
                                  </p>
                                ) : null}
                              </div>
                              <Badge
                                variant={status === 'cached' ? 'secondary' : 'outline'}
                                className="shrink-0 whitespace-nowrap">
                                {statusLabel}
                              </Badge>
                            </div>
                          )
                        })}
                      </div>
                    ) : null}
                    {detail.connectors.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-muted-foreground text-xs">
                          {t('workspace.resources.engineerConnectors', { defaultValue: '连接器' })}
                        </p>
                        {detail.connectors.map((connector) => {
                          const preparation = connectorStatuses?.[connector.id] ?? {}
                          const status = getEngineerRecruitConnectorStatus(preparation)
                          const statusLabel = getEngineerRecruitConnectorStatusLabel(status)
                          const action = getEngineerRecruitConnectorAction(status)
                          return (
                            <div
                              key={`${connector.id}:${connector.version}`}
                              className="flex min-w-0 items-center gap-2 rounded-lg border border-border-subtle bg-background px-3 py-2 text-sm">
                              <LinkIcon className="size-4 shrink-0 text-muted-foreground" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">{connector.displayName || connector.name}</p>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                  <Badge
                                    variant={
                                      status === 'connected' || status === 'authorized' ? 'secondary' : 'outline'
                                    }
                                    className="whitespace-nowrap">
                                    {statusLabel}
                                  </Badge>
                                </div>
                                {preparation.detail ? (
                                  <p className="mt-0.5 line-clamp-2 break-words text-muted-foreground text-[11px]">
                                    {preparation.detail}
                                  </p>
                                ) : null}
                              </div>
                              {action && onConnectorAction ? (
                                <Button
                                  variant="link"
                                  size="sm"
                                  className="h-auto shrink-0 px-0 text-xs"
                                  disabled={busy}
                                  onClick={() => onConnectorAction(connector, action, preparation)}>
                                  {action === 'authorize'
                                    ? t('workspace.resources.engineerGoAuthorize', { defaultValue: '去授权' })
                                    : t('workspace.resources.engineerGoConnect', { defaultValue: '去连接' })}
                                </Button>
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                    ) : null}
                  </section>
                ) : null}
                <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-muted-foreground text-sm leading-5">
                  {question
                    ? t('workspace.resources.engineerRecruitAskHint', {
                        defaultValue: '连接完成后可进入工程师页面，引导问题只会填入可编辑草稿，不会自动发送。'
                      })
                    : t('workspace.resources.engineerRecruitConnectHint', {
                        defaultValue: '招募会下载工程师所需的 Skill 和连接器。连接器保持未连接，直到你完成连接。'
                      })}
                </div>
              </div>
            </div>
            <DialogFooter className="shrink-0 flex-wrap gap-2 border-border-subtle border-t px-6 py-4">
              <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="outline"
                loading={busy}
                disabled={busy || detail.canRecruit === false}
                onClick={() => onConfirm('later')}>
                {t('workspace.resources.engineerRecruitLater', { defaultValue: '仅招募，稍后连接' })}
              </Button>
              <Button
                loading={busy}
                disabled={busy || detail.canRecruit === false}
                onClick={() => onConfirm('connect')}>
                {t('workspace.resources.engineerRecruitAndConnect', { defaultValue: '确认招募并去连接' })}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function Stat({ count, label }: { count: number; label: ReactNode }) {
  return (
    <div className="rounded-lg border border-border-subtle bg-muted/20 px-3 py-2">
      <p className="font-semibold text-base">{count}</p>
      <p className="mt-1 text-muted-foreground">{label}</p>
    </div>
  )
}

type EngineerConnectionQueueDialogProps = {
  queue: EngineerConnectionQueue | null
  busy?: boolean
  error?: string | null
  onOpenChange: (open: boolean) => void
  onConnect: () => void
  onSkip: () => void
  /** 等待浏览器授权回调期间用户点「取消」时中止授权流程；对齐原型 processing 弹窗的「取消」。 */
  onCancelAuthorization?: (server: McpServer) => void
}

export function EngineerConnectionQueueDialog({
  queue,
  busy = false,
  error,
  onOpenChange,
  onConnect,
  onSkip,
  onCancelAuthorization
}: EngineerConnectionQueueDialogProps) {
  const { t } = useTranslation()
  const current = queue?.servers[queue.index]
  const cachedTools = useSharedCacheValue(current ? `mcp.tools.${current.id}` : 'mcp.tools.__empty__')
  const endpoint = current?.baseUrl || current?.command
  const cancelDirect = () => {
    if (busy && current) onCancelAuthorization?.(current)
    onOpenChange(false)
  }
  return (
    <Dialog open={Boolean(queue)} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          queue?.direct
            ? 'grid max-h-[90vh] w-[calc(100%-2.5rem)] sm:max-w-[680px] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-[24px] p-0'
            : 'max-w-[520px]'
        }>
        {queue ? (
          <>
            <DialogHeader
              className={
                queue.direct
                  ? 'min-h-[60px] flex-row items-center border-border-subtle border-b px-6 py-4 pr-14'
                  : undefined
              }>
              <DialogTitle className={queue.direct ? 'text-lg' : undefined}>
                {queue.direct
                  ? current?.isTrusted === false
                    ? t('workspace.resources.engineerAuthorizeConnector', { defaultValue: '授权并连接' })
                    : t('workspace.resources.engineerConfirmConnector', { defaultValue: '确认连接' })
                  : t('workspace.resources.engineerConnectDialogTitle', { defaultValue: '连接工程师' })}
              </DialogTitle>
              {!queue.direct ? (
                <p className="text-muted-foreground text-sm">
                  {t('workspace.resources.engineerConnectProgress', {
                    defaultValue: '连接器 {{current}}/{{total}}',
                    current: Math.min(queue.index + 1, queue.servers.length),
                    total: queue.servers.length
                  })}
                </p>
              ) : null}
            </DialogHeader>
            {current ? (
              <div className={queue.direct ? 'min-h-0 space-y-5 overflow-y-auto px-6 py-5' : 'space-y-3 py-2'}>
                <div
                  className={
                    queue.direct
                      ? 'flex items-center gap-4'
                      : 'rounded-xl border border-border-subtle bg-muted/20 px-4 py-3'
                  }>
                  {queue.direct ? <CatalogAvatar name={current.name} colorKey={current.id} detail /> : null}
                  <div className="min-w-0">
                    <p className={queue.direct ? 'font-semibold text-xl' : 'font-medium'}>{current.name}</p>
                    <p className="mt-1 text-muted-foreground text-sm">
                      {queue.direct ? '本地工程师' : current.description || t('settings.mcp.noDescriptionAvailable')}
                    </p>
                  </div>
                </div>
                {queue.direct && endpoint ? (
                  <div className="rounded-xl bg-muted/50 px-3.5 py-3">
                    <p className="text-muted-foreground text-xs">
                      {current.type === 'stdio' ? '启动命令' : '服务地址'} ·{' '}
                      {current.type === 'streamableHttp' ? 'Streamable HTTP' : current.type?.toUpperCase()}
                    </p>
                    <p className="mt-1 break-all font-mono text-sm">{endpoint}</p>
                  </div>
                ) : null}
                {queue.direct && Array.isArray(cachedTools) && cachedTools.length > 0 ? (
                  <div>
                    <p className="mb-2 font-medium text-[15px]">允许的操作</p>
                    <div className="flex flex-wrap gap-x-5 gap-y-2 text-muted-foreground text-sm">
                      {cachedTools.map((tool) => (
                        <span key={tool.name} className="inline-flex items-center gap-1.5">
                          ✓ {tool.name}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {queue.direct ? (
                  <p className="text-muted-foreground text-sm leading-6">
                    仅模拟连接与授权，不会启动程序或传输任务数据。
                  </p>
                ) : null}
                <p className="text-muted-foreground text-sm leading-6">
                  {busy
                    ? t('workspace.resources.engineerConnectorAuthorizingHint', {
                        defaultValue: '正在等待浏览器完成授权，请稍候…'
                      })
                    : queue.direct
                      ? current.isTrusted === false
                        ? t('workspace.resources.engineerAuthorizeConnectorHint', {
                            defaultValue: '请核对授权范围。确认后将以当前账号连接此服务。'
                          })
                        : t('workspace.resources.engineerConfirmConnectorHint', {
                            defaultValue: '请核对服务地址和运行条件，确认后连接此服务。'
                          })
                      : t('workspace.resources.engineerConnectHint', {
                          defaultValue: '点击连接后将启用连接器，并在需要时打开授权页面。'
                        })}
                </p>
                {error ? (
                  <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive text-sm">
                    {error}
                  </p>
                ) : null}
              </div>
            ) : null}
            <DialogFooter className={queue.direct ? 'border-border-subtle border-t px-6 py-4' : undefined}>
              <Button
                variant="outline"
                disabled={!queue.direct && busy}
                onClick={() => (queue.direct ? cancelDirect() : onSkip())}>
                {queue.direct
                  ? t('common.cancel')
                  : t('workspace.resources.engineerConnectSkip', { defaultValue: '跳过此项' })}
              </Button>
              <Button disabled={busy} loading={busy} onClick={onConnect}>
                {error
                  ? t('common.retry')
                  : queue.direct
                    ? t('workspace.resources.engineerConnectNow', { defaultValue: '允许并连接' })
                    : t('workspace.resources.engineerConnectNow', { defaultValue: '连接并继续' })}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
