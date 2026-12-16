import type { FC, ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, EmptyState, ScrollArea } from '@cherrystudio/ui'
import {
  CatalogCardContent,
  catalogCardClass,
  catalogGridClass
} from '@renderer/components/resourceCatalog/CatalogCard'
import { CatalogCardAction } from '@renderer/components/resourceCatalog/CatalogCardAction'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useOrgConnectors, type OrgConnectorItem } from '@renderer/hooks/useOrgConnectors'
import { getMcpTypeLabelKey } from '@renderer/i18n/label'
import { toast } from '@renderer/services/toast'

import { ConnectorMetadata } from './ConnectorMetadata'

// [enterprise] T0 组织连接器目录：企业下发的直连型 SSE MCP，一键安装为本地 MCP 服务器
interface OrgConnectorCatalogData {
  connectors: OrgConnectorItem[]
  loading: boolean
  error: string | null
  install: (slug: string) => Promise<void>
  installing: Set<string>
  refetch: () => Promise<void>
}

interface OrgConnectorListProps {
  variant?: 'settings' | 'catalog'
  searchText?: string
  toolbarStart?: ReactNode
  // [enterprise] 页面提升后的同一 catalog 实例；提供时由页面注入，组件不再重复请求
  catalog?: OrgConnectorCatalogData
}

// [enterprise] 内部视图：始终接收 catalog 作为 prop，不调用 hook（避免条件 hook 与重复请求）
const OrgConnectorListContent: FC<{
  variant?: 'settings' | 'catalog'
  searchText?: string
  catalog: OrgConnectorCatalogData
}> = ({ variant = 'catalog', catalog, searchText = '' }) => {
  const { t } = useTranslation()
  const { connectors, loading, error, install, installing, refetch } = catalog
  const { mcpServers, refetch: refetchMcpServers } = useMcpServers()

  const [pending, setPending] = useState<Set<string>>(() => new Set())
  const isCatalog = variant === 'catalog'

  useEffect(() => {
    if (!loading && !error) void refetchMcpServers()
  }, [error, loading, refetchMcpServers])

  const filteredConnectors = useMemo(() => {
    const keyword = searchText.trim().toLowerCase()
    if (!keyword) return connectors
    return connectors.filter(
      (c) => c.name.toLowerCase().includes(keyword) || c.description.toLowerCase().includes(keyword)
    )
  }, [connectors, searchText])

  const handleInstall = async (slug: string) => {
    setPending((current) => new Set(current).add(slug))
    try {
      await install(slug)
      await refetchMcpServers()
      toast.success(t('settings.mcp.addSuccess'))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('settings.mcp.addError'))
    } finally {
      setPending((current) => {
        const next = new Set(current)
        next.delete(slug)
        return next
      })
    }
  }

  if (!isCatalog) return null

  const hasStaleData = connectors.length > 0

  if (loading && connectors.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground text-sm">{t('common.loading')}</div>
    )
  }

  // [enterprise] 首次失败（无任何数据）才整屏报错；刷新失败（已有旧卡片）转为非阻塞提示，保留旧列表
  if (error && !hasStaleData) {
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground text-sm">
        {error}
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          {t('common.refresh')}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* [enterprise] 刷新失败非阻塞提示：错误不覆盖已加载的旧卡片，仅顶部提示 + 刷新 */}
      {error && hasStaleData ? (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive text-sm">
          <span className="min-w-0 flex-1 truncate">{error}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t('common.refresh')}
          </Button>
        </div>
      ) : null}
      {filteredConnectors.length === 0 ? (
        <EmptyState
          title={searchText.trim() ? t('common.no_results') : t('library.org_skill.empty_title')}
          className="flex-1"
        />
      ) : (
        <ScrollArea className="@container/catalog min-h-0 flex-1" contentProps={{ className: 'px-6 pb-5' }}>
          <div className={catalogGridClass}>
            {filteredConnectors.map((connector) => {
              const id = connector.resourceId ?? connector.slug
              const matches = mcpServers.filter((server) => {
                if (connector.sourceReference) return server.reference === connector.sourceReference
                if (!connector.resourceId) return server.name === connector.name
                // 旧版个人目录只提供当前服务的安装状态和资源 ID。同 ID 跨服务时不猜测。
                return (
                  connector.installed &&
                  server.reference?.startsWith('cowork-resource:mcp:') &&
                  server.reference.endsWith(`:${connector.resourceId}`)
                )
              })
              const server = matches.length === 1 ? matches[0] : undefined
              const installed = matches.length > 0 || (!connector.sourceReference && Boolean(connector.installed))
              const logoUrl = connector.resourceId
                ? connector.iconUrl
                : typeof connector.config.logoUrl === 'string'
                  ? connector.config.logoUrl
                  : ''
              return (
                <article key={id} className={catalogCardClass}>
                  <CatalogCardContent
                    avatar={{ name: connector.name, colorKey: server?.name ?? connector.name, iconUrl: logoUrl }}
                    description={connector.description.trim() || t('settings.mcp.noDescriptionAvailable')}
                    metadata={<ConnectorMetadata type={t(getMcpTypeLabelKey(connector.type))} />}
                    actions={
                      <CatalogCardAction
                        installed={installed}
                        installLabel={t('settings.mcp.install')}
                        installedLabel={t('settings.skills.installed')}
                        busy={installing.has(id) || pending.has(id)}
                        onInstall={() => void handleInstall(id)}
                      />
                    }
                  />
                </article>
              )
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}

// [enterprise] 独立使用包装组件：调用 hook（保留独立使用时 hook 行为）。
// 页面级通过 catalog prop 注入已提升的同一实例；enabled=false 时内部 hook 不再发起重复请求。
const OrgConnectorList: FC<OrgConnectorListProps> = ({ variant = 'catalog', catalog, searchText = '' }) => {
  // const { connectors, loading, error, install, installing, refetch } = useOrgConnectors(variant === 'catalog')
  const internalCatalog = useOrgConnectors(catalog ? false : variant === 'catalog')
  const data = catalog ?? internalCatalog
  return <OrgConnectorListContent variant={variant} catalog={data} searchText={searchText} />
}

export default OrgConnectorList
