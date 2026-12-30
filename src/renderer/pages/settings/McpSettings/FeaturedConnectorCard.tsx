import { Check, ChevronDown, CircleAlert, Hourglass, LoaderCircle, Plus, RotateCcw, Unlink } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Tooltip } from '@cherrystudio/ui'
import { useMutation } from '@data/hooks/useDataApi'
import { useMcpServerTrust } from '@renderer/components/mcp/useMcpServerTrust'
import { CatalogCardContent, catalogCardClass } from '@renderer/components/resourceCatalog/CatalogCard'
import { CatalogDetailDialog } from '@renderer/components/resourceCatalog/CatalogDetailDialog'
import type { OrgConnectorItem } from '@renderer/hooks/useOrgConnectors'
import { getMcpTypeLabelKey } from '@renderer/i18n/label'
import { ipcApi } from '@renderer/ipc'
import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'
import type { McpRuntimeStatus } from '@shared/data/cache/cacheValueTypes'
import type { McpServer } from '@shared/data/types/mcpServer'
import { redactSecretText } from '@shared/utils/redaction'

import McpLogsTab from './McpLogsTab'

export function matchesConnector(connector: OrgConnectorItem, server: McpServer) {
  if (connector.sourceReference) return server.reference === connector.sourceReference
  if (connector.resourceId)
    return Boolean(
      connector.installed &&
      server.reference?.startsWith('cowork-resource:mcp:') &&
      server.reference.endsWith(':' + connector.resourceId)
    )
  // MEA:mcp-connector-discovery Never operate on a same-name custom server.
  return (
    server.tags?.includes('org') &&
    !server.reference &&
    server.name === connector.name &&
    server.type === connector.type &&
    (connector.type === 'stdio' || server.baseUrl === connector.baseUrl)
  )
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  connector: OrgConnectorItem
  server?: McpServer
  runtime?: McpRuntimeStatus
  ambiguous: boolean
  installing: boolean
  install: (id: string) => Promise<void>
  refresh: () => Promise<McpServer[]>
  refreshCatalog: () => Promise<void>
}

export function FeaturedConnectorCard({
  open,
  onOpenChange,
  connector,
  server,
  runtime,
  ambiguous,
  installing,
  install,
  refresh,
  refreshCatalog
}: Props) {
  const { t } = useTranslation()
  const [attempt, setAttempt] = useState<{
    controller: AbortController
    activation?: Promise<unknown>
    serverId?: string
  }>()
  const [stopping, setStopping] = useState(false)
  const [failure, setFailure] = useState<string>()
  const { trigger: update } = useMutation('PATCH', '/mcp-servers/:id', { refresh: ['/mcp-servers'] })
  // Persist any trust change together with activation for the resolved server ID.
  const { ensureServerTrusted } = useMcpServerTrust(() => {})
  const active = server?.isActive
  const waiting = active && runtime?.authorizing
  const connected = active && runtime?.state === 'connected'
  const busy = stopping || !!attempt || installing || (active && runtime?.state === 'connecting' && !failure)
  const error = failure || (active && runtime?.state === 'error')
  const status = ambiguous
    ? 'unavailable'
    : waiting
      ? 'authorizing'
      : busy
        ? 'connecting'
        : connected
          ? 'connected'
          : error
            ? 'error'
            : 'disconnected'
  const { state, label, Icon } = {
    unavailable: {
      state: t('settings.mcp.runtimeStatus.unavailable'),
      label: t('settings.mcp.runtimeStatus.unavailable'),
      Icon: Plus
    },
    authorizing: { state: t('settings.mcp.runtimeStatus.authorizing'), label: t('common.cancel'), Icon: Hourglass },
    connecting: {
      state: t('settings.mcp.runtimeStatus.connecting'),
      label: t('settings.mcp.runtimeStatus.connecting'),
      Icon: LoaderCircle
    },
    connected: {
      state: t('settings.mcp.runtimeStatus.connected'),
      label: t('settings.mcp.connector.disconnect'),
      Icon: Check
    },
    error: {
      state: t('settings.mcp.addServer.importFrom.connectionFailed'),
      label: t('common.retry'),
      Icon: RotateCcw
    },
    disconnected: {
      state: t('settings.mcp.connector.disconnected'),
      label: t('settings.mcp.connector.connect'),
      Icon: Plus
    }
  }[status]
  const avatar = {
    name: connector.name,
    colorKey: server?.name ?? connector.name,
    iconUrl: connector.iconUrl ?? (typeof connector.config.logoUrl === 'string' ? connector.config.logoUrl : undefined)
  }
  const description = connector.description.trim() || t('settings.mcp.noDescriptionAvailable')
  const type = t(getMcpTypeLabelKey(connector.type))
  const canCancel = status === 'connecting' && !stopping && (!!attempt || (active && runtime?.state === 'connecting'))
  const disabled = stopping || ambiguous || Boolean(busy && !waiting)

  async function cancelConnection() {
    attempt?.controller.abort()
    setStopping(true)
    try {
      const serverId = attempt ? attempt.serverId : server?.id
      if (!serverId) return
      await attempt?.activation
      await update({ params: { id: serverId }, body: { isActive: false } })
      await ipcApi.request('mcp.server.stop', { serverId })
    } catch {
      toast.error(t('settings.mcp.runtimeStatus.error'))
    } finally {
      setAttempt(undefined)
      setStopping(false)
    }
  }

  async function run(disconnect = Boolean(connected)) {
    if (disabled) return
    if (waiting && server) {
      try {
        await ipcApi.request('mcp.server.cancel_authorization', { serverId: server.id })
      } catch {
        toast.error(t('settings.mcp.runtimeStatus.error'))
      }
      return
    }
    if (
      disconnect &&
      !(await popup.confirm({
        title: t('settings.mcp.connector.confirm', { name: connector.name }),
        content: t('settings.mcp.connector.warning'),
        okText: t('settings.mcp.connector.disconnect'),
        cancelText: t('common.cancel'),
        okButtonProps: { danger: true }
      }))
    )
      return
    const controller = new AbortController()
    const { signal } = controller
    if (disconnect) setStopping(true)
    else setAttempt({ controller })
    setFailure(undefined)
    try {
      if (disconnect && server) {
        await ipcApi.request('mcp.server.remove', { serverId: server.id })
        await Promise.all([refresh(), refreshCatalog()])
        return
      }
      let target = server
      if (!target) {
        await install(connector.resourceId ?? connector.slug)
        if (signal.aborted) return
        const matches = (await refresh()).filter((item) => matchesConnector({ ...connector, installed: true }, item))
        if (matches.length !== 1) throw new Error('Missing or ambiguous connector')
        target = matches[0]
      }
      if (signal.aborted) return
      const trusted = await ensureServerTrusted(target)
      if (!trusted || signal.aborted) return
      const activation = update({
        params: { id: target.id },
        body: {
          isActive: true,
          ...(trusted !== target ? { isTrusted: trusted.isTrusted, trustedAt: trusted.trustedAt } : {})
        }
      })
      setAttempt({ controller, serverId: target.id, activation })
      await activation
      if (signal.aborted) return
      await ipcApi.request('mcp.server.refresh_tools', { serverId: target.id })
    } catch (cause) {
      if (signal.aborted) return
      setFailure((cause instanceof Error ? cause.message : String(cause ?? '')) || t('error.unknown'))
      toast.error(
        disconnect ? t('settings.mcp.runtimeStatus.error') : t('settings.mcp.addServer.importFrom.connectionFailed')
      )
    } finally {
      if (disconnect) setStopping(false)
      else if (!signal.aborted) setAttempt(undefined)
    }
  }
  return (
    <>
      <article className={catalogCardClass}>
        <button
          type="button"
          className="absolute inset-0 z-[1] cursor-pointer rounded-2xl focus-visible:outline-ring"
          aria-label={connector.name}
          onClick={() => onOpenChange(true)}
        />
        <CatalogCardContent
          avatar={avatar}
          description={description}
          metadata={
            <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground text-xs">{type}</span>
            </div>
          }
          status={
            waiting && (
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium">
                {t('settings.mcp.connector.authorizationRequired')}
              </span>
            )
          }
          actions={
            <Tooltip placement="top" asChild content={connected || waiting ? state : label}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={connected || waiting ? state : label}
                className="relative z-10 m-0.5 size-5 shrink-0 self-start rounded bg-muted after:absolute after:-inset-1 hover:bg-accent"
                disabled={disabled}
                onClick={() => (connected || waiting ? onOpenChange(true) : void run())}>
                <Icon className={busy && !waiting ? 'size-3 animate-spin' : 'size-3.5'} strokeWidth={2.5} />
              </Button>
            </Tooltip>
          }
        />
      </article>
      {open && (
        <CatalogDetailDialog
          name={connector.name}
          avatar={avatar}
          description={description}
          onClose={() => onOpenChange(false)}
          fields={[
            [t('settings.mcp.type'), type],
            [t('settings.mcp.connector.status'), state]
          ]}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                className="mt-2 h-8 min-w-24 gap-2 rounded-lg"
                disabled={disabled}
                onClick={() => void run()}>
                {connected && !busy ? (
                  <Unlink className="size-4" />
                ) : (
                  <Icon className={busy && !waiting ? 'size-4 animate-spin' : 'size-4'} />
                )}
                {label}
              </Button>
              {canCancel && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 h-8 rounded-lg"
                  onClick={() => void cancelConnection()}>
                  {t('common.cancel')}
                </Button>
              )}
              {status === 'error' && server && (
                <Button variant="outline" size="sm" className="mt-2 h-8 rounded-lg" onClick={() => void run(true)}>
                  {t('settings.mcp.connector.disconnect')}
                </Button>
              )}
            </div>
          }>
          {status === 'error' && (
            <ConnectorFailure key={server?.id} serverId={server?.id} reason={runtime?.lastError || failure} />
          )}
        </CatalogDetailDialog>
      )}
    </>
  )
}

function ConnectorFailure({ serverId, reason }: { serverId?: string; reason?: string }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const message = reason?.includes('Dynamic Client Registration rejected (HTTP 429)')
    ? t('settings.mcp.connector.registrationLimited')
    : redactSecretText(reason || t('error.unknown'))

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <CircleAlert className="size-4" />
          {t('settings.mcp.connector.failureReason')}
        </h3>
        {serverId && (
          <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? t('settings.mcp.connector.collapseLogs') : t('settings.mcp.connector.viewLogs')}
            <ChevronDown className={expanded ? 'size-4 rotate-180' : 'size-4'} />
          </Button>
        )}
      </div>
      <p className="selectable leading-6">{message}</p>
      {expanded && serverId && <McpLogsTab serverId={serverId} />}
    </section>
  )
}
