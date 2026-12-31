import type { FC, ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CatalogPreviewCard } from '@renderer/components/resourceCatalog/CatalogCard'
import { CatalogDownloadButton } from '@renderer/components/resourceCatalog/CatalogCardAction'
import { CatalogDetailDialog } from '@renderer/components/resourceCatalog/CatalogDetailDialog'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useOrgConnectors } from '@renderer/hooks/useOrgConnectors'
import { getMcpTypeLabelKey } from '@renderer/i18n/label'
import { toast } from '@renderer/services/toast'

import { ConnectorInstalledMark } from './ConnectorInstalledMark'

// [enterprise] T0 组织连接器目录：企业下发的直连型 SSE MCP，一键安装为本地 MCP 服务器
interface OrgConnectorListProps {
  search?: string
  variant?: 'settings' | 'catalog'
  toolbarStart?: ReactNode
}

const catalogStatusClassName = 'flex flex-1 items-center justify-center py-10 text-center text-muted-foreground text-sm'

// const OrgConnectorList: FC<OrgConnectorListProps> = ({ variant = 'catalog', toolbarStart }) => {
const OrgConnectorList: FC<OrgConnectorListProps> = ({ variant = 'catalog', search = '' }) => {
  const { t } = useTranslation()
  // const { connectors, loading, error, install, installing, refetch } = useOrgConnectors(variant === 'catalog')
  const { connectors, loading, error, install, installing, installedKeys } = useOrgConnectors(variant === 'catalog')
  const { refetch: refetchMcpServers } = useMcpServers()

  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selected = connectors.find((connector) => connector.resourceKey === selectedKey)
  const isCatalog = variant === 'catalog'

  useEffect(() => {
    if (!loading && !error) void refetchMcpServers()
  }, [error, loading, refetchMcpServers])

  const filteredConnectors = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return connectors
    return connectors.filter(
      (c) => c.name.toLowerCase().includes(keyword) || c.description.toLowerCase().includes(keyword)
    )
  }, [connectors, search])

  // 轮询安装状态太重；这里以「同名 MCP 服务器已存在」视为已安装（与内置列表的判定一致）
  // const isInstalled = (name: string) => mcpServers.some((s) => s.name === name)
  // MEA:enterprise-java-resources 同名本地连接器不代表当前来源已安装。
  const isInstalled = (resourceKey: string) => installedKeys.has(resourceKey)

  const handleInstall = async (slug: string) => {
    try {
      await install(slug)
      await refetchMcpServers()
      toast.success(t('settings.mcp.addSuccess'))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('settings.mcp.addError'))
    }
  }

  if (!isCatalog) return null

  return (
    <div className="flex flex-1 flex-col pb-5">
      {loading && connectors.length === 0 ? (
        <div className={catalogStatusClassName} role="status">
          {t('common.loading')}
        </div>
      ) : error ? (
        <div className={catalogStatusClassName} role="alert">
          {error}
        </div>
      ) : filteredConnectors.length === 0 ? (
        <div className={catalogStatusClassName}>{t('library.org_skill.empty_title')}</div>
      ) : (
        <div className="grid @[1120px]/mcp-discover:grid-cols-4 @[560px]/mcp-discover:grid-cols-2 @[840px]/mcp-discover:grid-cols-3 grid-cols-1 gap-3">
          {filteredConnectors.map((connector) => {
            const installed = isInstalled(connector.resourceKey)
            const busy = installing.has(connector.resourceKey)
            return (
              <CatalogPreviewCard
                key={connector.resourceKey}
                avatar={{ name: connector.name, colorKey: connector.resourceKey, iconUrl: connector.iconUrl }}
                description={connector.description.trim() || t('settings.mcp.noDescriptionAvailable')}
                onOpen={() => setSelectedKey(connector.resourceKey)}
                actions={
                  installed ? (
                    <ConnectorInstalledMark label={t('settings.skills.installed')} />
                  ) : (
                    <CatalogDownloadButton
                      busy={busy}
                      label={t('settings.mcp.install')}
                      onClick={() => void handleInstall(connector.resourceKey)}
                    />
                  )
                }
              />
            )
          })}
        </div>
      )}
      {selected && !error && (
        <CatalogDetailDialog
          name={selected.name}
          avatar={{ name: selected.name, colorKey: selected.resourceKey, iconUrl: selected.iconUrl }}
          description={selected.description}
          fields={[
            [t('settings.mcp.type'), selected.type ? t(getMcpTypeLabelKey(selected.type)) : undefined],
            [
              t('settings.mcp.connector.status'),
              t(isInstalled(selected.resourceKey) ? 'settings.skills.installed' : 'settings.mcp.notInstalled')
            ]
          ]}
          actions={null}
          onClose={() => setSelectedKey(null)}
        />
      )}
    </div>
  )
}

export default OrgConnectorList
