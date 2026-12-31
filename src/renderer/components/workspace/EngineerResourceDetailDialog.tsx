import { Check, ChevronDown, CircleAlert, Info, ShieldCheck, Wrench } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import { SkillCatalogDetailDialog } from '@renderer/components/resourceCatalog/catalog'
import { CatalogAvatar } from '@renderer/components/resourceCatalog/CatalogCard'
import { CatalogDetailDialog } from '@renderer/components/resourceCatalog/CatalogDetailDialog'
import {
  getMcpConnectorActionLabel,
  getMcpConnectorStatusLabel,
  type McpRuntimeStatusState
} from '@renderer/components/resourceCatalog/dialogs/components/mcpCapabilityMetadata'
import { useSharedCacheValue } from '@renderer/data/hooks/useCache'
import { ipcApi } from '@renderer/ipc'
import type { McpRuntimeStatus } from '@shared/data/cache/cacheValueTypes'
import type { McpServer } from '@shared/data/types/mcpServer'
import type { EngineerConnector, EngineerSkill } from '@shared/data/types/officialEngineer'
import type { InstalledSkill } from '@shared/types/skill'

const mcpToolsCacheKey = (serverId: string): `mcp.tools.${string}` => `mcp.tools.${serverId}`

export type EngineerResourceDetailTarget =
  | { kind: 'skill'; source: 'official'; resource: EngineerSkill }
  | { kind: 'connector'; source: 'official'; resource: EngineerConnector }
  | { kind: 'skill'; source: 'local'; resource: InstalledSkill }
  | { kind: 'connector'; source: 'local'; resource: McpServer }

type DetailRecord = Record<string, unknown>

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function formatDate(value: unknown): string | undefined {
  const text = asString(value)
  return text ? text.slice(0, 10) : undefined
}

function getDetailValue(detail: DetailRecord | null, key: string, fallback?: unknown): unknown {
  return detail && key in detail ? detail[key] : fallback
}

function getResourceName(target: EngineerResourceDetailTarget, detail: DetailRecord | null): string {
  // Official engineers keep the identity from their local snapshot. The
  // server detail is supplementary and must not silently replace the locked
  // resource represented by the engineer.
  if (target.source === 'official') return target.resource.displayName || target.resource.name
  const value = getDetailValue(detail, 'displayName') ?? getDetailValue(detail, 'name')
  return asString(value) || target.resource.name
}

function getResourceDescription(target: EngineerResourceDetailTarget, detail: DetailRecord | null): string {
  const value = asString(getDetailValue(detail, 'description'))
  if (value) return value
  return target.resource.description || ''
}

function getResourceVersion(target: EngineerResourceDetailTarget, detail: DetailRecord | null): string {
  // The engineer snapshot is the source of truth for the version shown here.
  // A detail endpoint may have a newer catalog version than the engineer uses.
  if (target.source === 'official') return target.resource.version ?? '—'
  const value = asString(getDetailValue(detail, 'version'))
  if (value) return value
  if (target.kind === 'skill') return target.resource.version || '—'
  return '—'
}

function statusLabel(
  target: EngineerResourceDetailTarget,
  t: ReturnType<typeof useTranslation>['t'],
  mcpRuntimeStatus?: McpRuntimeStatus
): string {
  if (target.source === 'local') {
    if (target.kind === 'skill') return target.resource.isEnabled ? t('common.enabled') : t('common.disabled')
    const runtimeState: McpRuntimeStatusState =
      mcpRuntimeStatus?.state ?? (target.resource.isActive ? 'unknown' : 'disabled')
    return getMcpConnectorStatusLabel(target.resource, runtimeState, mcpRuntimeStatus?.authorizing)
  }
  const resource = target.resource
  if (resource.status === 'active') return t('workspace.resources.engineerResourceAvailable')
  if (resource.status === 'disabled') return t('common.disabled')
  if (resource.status === 'offline') return t('workspace.resources.engineerResourceOffline')
  if (resource.status === 'pending') return t('workspace.resources.engineerResourcePending')
  return resource.statusReason || resource.offlineReason || t('workspace.resources.engineerResourceError')
}

function getLocalConnectorType(server: McpServer): string {
  return server.type === 'streamableHttp' ? 'Streamable HTTP' : server.type?.toUpperCase() || 'MCP'
}

type ConnectorDetailTarget = Extract<EngineerResourceDetailTarget, { kind: 'connector' }>

export type EngineerConnectorLocalState = {
  server?: McpServer
  runtimeStatus?: McpRuntimeStatus
}

function getOfficialConnectorTools(target: ConnectorDetailTarget, detail: DetailRecord | null): string[] {
  const detailTools = getDetailValue(detail, 'tools')
  if (Array.isArray(detailTools)) {
    const names = detailTools
      .map((item) => (typeof item === 'string' ? item : item && typeof item === 'object' ? item.name : undefined))
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    if (names.length > 0) return names
  }
  return target.source === 'official' ? target.resource.tools.map((tool) => tool.name) : []
}

function ConnectorDetailDialog({
  target,
  detail,
  loading,
  error,
  onOpenChange,
  runtimeStatus,
  onOpenConnectorSettings,
  onConnectConnector,
  localState,
  onDisconnect,
  onRevoke
}: {
  target: ConnectorDetailTarget
  detail: DetailRecord | null
  loading: boolean
  error: string | null
  onOpenChange: (open: boolean) => void
  runtimeStatus?: McpRuntimeStatus
  onOpenConnectorSettings?: (serverId?: string) => void
  onConnectConnector?: (server: McpServer) => void
  localState?: EngineerConnectorLocalState
  onDisconnect?: (server: McpServer) => void
  onRevoke?: (server: McpServer) => void
}) {
  const { t } = useTranslation()
  const resource = target.resource
  const officialResource = resource as EngineerConnector
  const localResource = resource as McpServer
  const linkedServer = target.source === 'official' ? localState?.server : localResource
  const effectiveRuntimeStatus = target.source === 'official' ? localState?.runtimeStatus : runtimeStatus
  const cachedTools = useSharedCacheValue(mcpToolsCacheKey(linkedServer?.id ?? '__empty__'))
  const name = getResourceName(target, detail)
  const description = getResourceDescription(target, detail)
  const version = getResourceVersion(target, detail)
  const localConnected =
    Boolean(linkedServer) &&
    effectiveRuntimeStatus?.state === 'connected' &&
    linkedServer?.isActive &&
    linkedServer.isTrusted === true
  const isAvailable = target.source === 'official' ? officialResource.status === 'active' : localResource.isActive
  const platformDisabled = target.source === 'official' && !isAvailable
  const status = linkedServer
    ? statusLabel({ kind: 'connector', source: 'local', resource: linkedServer }, t, effectiveRuntimeStatus)
    : target.source === 'official'
      ? isAvailable
        ? t('workspace.resources.engineerConnectorStatusDisconnected', { defaultValue: '未连接' })
        : statusLabel(target, t)
      : statusLabel(target, t, effectiveRuntimeStatus)
  const tools =
    cachedTools && cachedTools.length > 0
      ? cachedTools.map((tool) => tool.name).filter(Boolean)
      : getOfficialConnectorTools(target, detail)
  const baseUrl =
    target.source === 'official'
      ? asString(getDetailValue(detail, 'baseUrl')) || officialResource.baseUrl
      : localResource.baseUrl || localResource.command
  const connectionAction =
    !platformDisabled && (onOpenConnectorSettings || onConnectConnector) && !localConnected
      ? linkedServer
        ? linkedServer.isTrusted === false || linkedServer.shouldConfig
          ? t('workspace.resources.engineerConnectNow', { defaultValue: '授权并连接' })
          : getMcpConnectorActionLabel(
              linkedServer,
              effectiveRuntimeStatus?.state ?? (linkedServer.isActive ? 'unknown' : 'disabled'),
              t
            )
        : target.source === 'official' && isAvailable
          ? t('workspace.resources.engineerConnectNow', { defaultValue: '授权并连接' })
          : undefined
      : undefined
  const canDisconnect = Boolean(linkedServer && localConnected && onDisconnect)
  const canRevoke = Boolean(linkedServer && linkedServer.isTrusted && onRevoke)
  // 对齐原型 processing 弹窗：浏览器 OAuth 等待回调期间不再允许从详情页重复发起连接。
  // 正常路径下详情页已关闭并切到 EngineerConnectionQueueDialog，这里只兜底用户中途
  // 关掉确认弹窗、再从工程师详情重新点进连接器的情况。
  const authorizationPending = Boolean(linkedServer && effectiveRuntimeStatus?.authorizing)

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="grid max-h-[90vh] w-[calc(100%-2.5rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[610px]">
        <DialogHeader className="min-h-[60px] flex-row items-center justify-between gap-2 border-border-subtle border-b px-6 py-4 pr-14 text-left">
          <DialogTitle className="min-w-0 break-words text-lg">
            {t('workspace.resources.engineerConnectorDetailTitle', { defaultValue: '连接器详情' })}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto px-6 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <CatalogAvatar
              name={name}
              colorKey={target.source + ':connector:' + resource.id}
              iconUrl={target.source === 'local' ? localResource.logoUrl : undefined}
              detail
            />
            <div className="min-w-0 flex-1">
              <h2 className="break-words font-semibold text-xl leading-7">{name}</h2>
              <p className="mt-1 text-muted-foreground text-xs">
                {target.source === 'official'
                  ? t('workspace.resources.engineerOfficialLocal') + ' · v' + version
                  : t('workspace.resources.engineerLocal')}
              </p>
            </div>
            <Badge variant="outline" className={isAvailable ? 'text-muted-foreground' : 'text-warning-foreground'}>
              {isAvailable ? <Info className="size-3.5" /> : <CircleAlert className="size-3.5" />}
              {status}
            </Badge>
          </div>

          {loading ? (
            <p role="status" className="text-muted-foreground text-sm">
              {t('common.loading')}
            </p>
          ) : null}
          {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-sm">{error}</p> : null}
          {description ? <p className="whitespace-pre-wrap text-sm leading-6">{description}</p> : null}

          <dl className="grid grid-cols-3 divide-x divide-border-subtle rounded-xl bg-muted/50 py-3 text-center">
            <div className="min-w-0 px-2">
              <dt className="text-muted-foreground text-xs">{t('workspace.resources.engineerResourceSource')}</dt>
              <dd className="mt-1 truncate font-medium text-sm">
                {target.source === 'official'
                  ? t('workspace.resources.engineerOfficialLocal')
                  : localResource.provider || t('workspace.resources.engineerLocal')}
              </dd>
            </div>
            <div className="min-w-0 px-2">
              <dt className="text-muted-foreground text-xs">{t('workspace.resources.engineerResourceType')}</dt>
              <dd className="mt-1 truncate font-medium text-sm">
                {target.source === 'official' ? officialResource.transportType : getLocalConnectorType(localResource)}
              </dd>
            </div>
            <div className="min-w-0 px-2">
              <dt className="text-muted-foreground text-xs">
                {t('workspace.resources.engineerConnectorAuthorization', { defaultValue: '账号授权' })}
              </dt>
              <dd className="mt-1 truncate font-medium text-sm">
                {localConnected
                  ? t('workspace.resources.engineerConnectorStatusConnected', { defaultValue: '已连接' })
                  : linkedServer?.isTrusted
                    ? t('workspace.resources.engineerConnectorAuthorizedMember', { defaultValue: '当前账号' })
                    : t('workspace.resources.engineerConnectorStatusDisconnected', { defaultValue: '未连接' })}
              </dd>
            </div>
          </dl>

          <section className="space-y-2">
            <h3 className="font-medium text-[15px]">
              {t('workspace.resources.engineerConnectorCapabilities', { defaultValue: '可用操作' })}
            </h3>
            {tools.length > 0 ? (
              <ul className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-background">
                {tools.map((tool) => (
                  <li key={tool} className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm">
                    <Check className="size-4 shrink-0 text-success" />
                    <span className="min-w-0 break-words">{tool}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-border-subtle px-3.5 py-3 text-muted-foreground text-sm">
                {t('workspace.resources.engineerNoAssets')}
              </p>
            )}
          </section>

          <div className="flex items-start gap-2 text-muted-foreground text-[13px] leading-6">
            {localConnected ? (
              <ShieldCheck className="mt-1 size-4 shrink-0" />
            ) : (
              <Info className="mt-1 size-4 shrink-0" />
            )}
            <span>
              {localConnected
                ? t('workspace.resources.engineerConnectorConnectedHint', {
                    defaultValue: '服务已连接并获得授权，可在任务中使用。'
                  })
                : target.source === 'official' && isAvailable
                  ? t('workspace.resources.engineerConnectorDetailHint', {
                      defaultValue: '该连接器会随工程师招募保留，完成连接后即可在任务中使用。'
                    })
                  : effectiveRuntimeStatus?.lastError
                    ? effectiveRuntimeStatus.lastError
                    : target.source === 'official'
                      ? officialResource.statusReason || officialResource.offlineReason || status
                      : status}
            </span>
          </div>

          <details className="group text-sm">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              {t('workspace.resources.engineerConnectorConnectionInfo', { defaultValue: '连接信息' })}
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-2 rounded-lg bg-muted/50 px-3.5 py-3 text-muted-foreground text-xs">
              <p>
                {t('workspace.resources.engineerResourceType')} ·{' '}
                {target.source === 'official' ? officialResource.transportType : getLocalConnectorType(localResource)}
              </p>
              {baseUrl ? <p className="mt-1 break-all font-mono text-foreground text-xs">{baseUrl}</p> : null}
            </div>
          </details>
        </div>
        <DialogFooter className="border-border-subtle border-t px-6 py-4">
          <div className="mr-auto flex flex-wrap items-center gap-1">
            {canRevoke ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onOpenChange(false)
                  onRevoke?.(linkedServer!)
                }}>
                {t('workspace.resources.engineerRevokeAuthorization', { defaultValue: '撤销个人授权' })}
              </Button>
            ) : null}
          </div>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.close')}
          </Button>
          {canDisconnect ? (
            <Button
              variant="outline"
              onClick={() => {
                onOpenChange(false)
                onDisconnect?.(linkedServer!)
              }}>
              {t('workspace.resources.engineerDisconnect', { defaultValue: '断开连接' })}
            </Button>
          ) : null}
          {connectionAction && (onOpenConnectorSettings || onConnectConnector) ? (
            <Button
              disabled={authorizationPending}
              loading={authorizationPending}
              onClick={() => {
                if (authorizationPending) return
                const serverId = linkedServer?.id ?? (target.source === 'local' ? localResource.id : undefined)
                if (linkedServer && onConnectConnector) onConnectConnector(linkedServer)
                else onOpenConnectorSettings?.(serverId)
                onOpenChange(false)
              }}>
              {authorizationPending
                ? t('workspace.resources.engineerConnectorAuthorizing', { defaultValue: '授权中…' })
                : connectionAction}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function EngineerResourceDetailDialog({
  target,
  onOpenChange,
  skillCache,
  updatingSkillId,
  onUpdateSkill,
  onOpenConnectorSettings,
  onConnectConnector,
  onOpenSkillSettings,
  mcpRuntimeStatuses,
  officialConnectorStates,
  onDisconnectConnector,
  onRevokeConnector
}: {
  target: EngineerResourceDetailTarget | null
  onOpenChange: (open: boolean) => void
  skillCache?: Readonly<Record<number, { localVersion?: string; outdated?: boolean }>>
  updatingSkillId?: number | null
  onUpdateSkill?: (skill: EngineerSkill) => void
  onOpenConnectorSettings?: (serverId?: string) => void
  onConnectConnector?: (server: McpServer) => void
  onOpenSkillSettings?: () => void
  mcpRuntimeStatuses?: Readonly<Record<string, McpRuntimeStatus>>
  officialConnectorStates?: Readonly<Record<number, EngineerConnectorLocalState>>
  onDisconnectConnector?: (server: McpServer) => void
  onRevokeConnector?: (server: McpServer) => void
}) {
  const { t } = useTranslation()
  const [detail, setDetail] = useState<DetailRecord | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setDetail(null)
    setError(null)
    setLoading(false)
    if (!target || target.source !== 'official') return
    setLoading(true)
    const request =
      target.kind === 'skill'
        ? ipcApi.request('enterprise.skills.detail', { id: target.resource.id })
        : ipcApi.request('enterprise.connectors.detail', { id: target.resource.id })
    request
      .then((value) => {
        if (!cancelled) setDetail(value as DetailRecord)
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [target])

  const resourceName = target ? getResourceName(target, detail) : ''
  const description = target ? getResourceDescription(target, detail) : ''
  const version = target ? getResourceVersion(target, detail) : '—'
  const localConnectorRuntimeStatus =
    target?.source === 'local' && target.kind === 'connector' ? mcpRuntimeStatuses?.[target.resource.id] : undefined
  const fields = useMemo(() => {
    if (!target) return [] as Array<[string, string]>
    const result: Array<[string, string]> = [
      [t('workspace.resources.engineerResourceStatus'), statusLabel(target, t, localConnectorRuntimeStatus)]
    ]
    if (target.kind === 'skill') {
      const author =
        asString(getDetailValue(detail, 'author')) ||
        (target.source === 'local' ? (target.resource.author ?? undefined) : (target.resource.author ?? undefined))
      const categories =
        (getDetailValue(detail, 'categories') as Array<{ name?: string }> | undefined)
          ?.map((item) => item.name)
          .filter(Boolean)
          .join(' · ') ||
        (target.source === 'official' ? target.resource.categories?.map((item) => item.name).join(' · ') : undefined)
      if (author) result.push([t('marketplace.author'), author])
      if (categories) result.push([t('marketplace.categories'), categories])
      const updated =
        formatDate(getDetailValue(detail, 'updateTime')) ||
        (target.source === 'local' ? formatDate(target.resource.updatedAt) : formatDate(target.resource.updateTime))
      if (updated) result.push([t('knowledge.data_source.table.columns.updated_at'), updated])
      if (target.source === 'local' && target.resource.source)
        result.push([t('workspace.resources.engineerResourceSource'), target.resource.source])
    } else {
      const transport =
        target.source === 'local' ? getLocalConnectorType(target.resource) : (target.resource.transportType ?? '—')
      result.push([t('workspace.resources.engineerResourceType'), transport])
      const baseUrl =
        asString(getDetailValue(detail, 'baseUrl')) ||
        (target.source === 'local' ? target.resource.baseUrl : target.resource.baseUrl)
      if (baseUrl) result.push([t('workspace.resources.engineerResourceAddress'), baseUrl])
    }
    return result
  }, [detail, localConnectorRuntimeStatus, t, target])

  const skillNeedsUpdate =
    target?.source === 'official' && target.kind === 'skill' && Boolean(skillCache?.[target.resource.id]?.outdated)

  if (!target) return null

  if (target.kind === 'connector') {
    return (
      <ConnectorDetailDialog
        target={target}
        detail={detail}
        loading={loading}
        error={error}
        runtimeStatus={localConnectorRuntimeStatus}
        localState={target.source === 'official' ? officialConnectorStates?.[target.resource.id] : undefined}
        onOpenConnectorSettings={onOpenConnectorSettings}
        onConnectConnector={onConnectConnector}
        onDisconnect={onDisconnectConnector}
        onRevoke={onRevokeConnector}
        onOpenChange={onOpenChange}
      />
    )
  }

  const avatar = {
    name: resourceName,
    colorKey: `${target.source}:${target.kind}:${target.resource.id}`,
    iconUrl: undefined
  }

  const actions =
    target.kind === 'skill' && target.source === 'local' && !target.resource.isEnabled && onOpenSkillSettings ? (
      <Button variant="outline" size="sm" className="mt-2" onClick={onOpenSkillSettings}>
        {t('workspace.resources.engineerOpenSkillSettings', { defaultValue: '去开启技能' })}
      </Button>
    ) : null

  const sharedChildren = (
    <>
      {loading ? <p role="status">{t('common.loading')}</p> : null}
      {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-sm">{error}</p> : null}
      <div className="flex items-center gap-2 text-muted-foreground text-sm">
        <Wrench className="size-4" />
        {target.source === 'official'
          ? t('workspace.resources.engineerResourceId', { id: target.resource.id })
          : target.resource.folderName}
      </div>
    </>
  )

  if (target.kind === 'skill') {
    return (
      <SkillCatalogDetailDialog
        name={resourceName}
        avatar={avatar}
        description={description}
        version={version}
        fields={fields}
        installed
        installing={updatingSkillId === target.resource.id}
        disabled={updatingSkillId !== null && updatingSkillId !== undefined && updatingSkillId !== target.resource.id}
        status={skillNeedsUpdate ? undefined : statusLabel(target, t)}
        updateAvailableOverride={skillNeedsUpdate}
        onInstall={
          skillNeedsUpdate && target.source === 'official' && onUpdateSkill
            ? () => onUpdateSkill(target.resource)
            : undefined
        }
        onClose={() => onOpenChange(false)}>
        {sharedChildren}
      </SkillCatalogDetailDialog>
    )
  }

  return (
    <CatalogDetailDialog
      name={resourceName}
      avatar={avatar}
      description={description}
      fields={fields}
      actions={actions}
      onClose={() => onOpenChange(false)}>
      {sharedChildren}
    </CatalogDetailDialog>
  )
}
