import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ScrollArea, Tabs, TabsContent, TabsList, TabsTrigger } from '@cherrystudio/ui'
import { ResourceCatalogTab, ResourceCatalogTabsList } from '@renderer/components/resourceCatalog/ResourceCatalogTabs'
import { useOrgAccountSession } from '@renderer/hooks/useOrgAccountSession'
import { cn } from '@renderer/utils/style'

import BuiltinMcpServerList from './BuiltinMcpServerList'
import ExternalKnowledgeConnectorList from './ExternalKnowledgeConnectorList'
import McpMarketList from './McpMarketList'
import McpServersList from './McpServersList'
// [enterprise] T0 组织连接器目录
import OrgConnectorList from './OrgConnectorList'

type CatalogTab = 'discover' | 'providers' | 'mine'

const catalogPanelClassName = 'min-h-0 flex-1 pt-3'
const discoverContentClassName = '@container/mcp-discover px-6 pt-5'
const publicSubtabClassName =
  'h-8 rounded-md px-2.5 py-0 text-xs after:hidden hover:bg-muted data-[state=active]:bg-muted'

// MEA：连接器展示发现和我的 MCP；改为 true 可恢复扩展目录原实现。
const showExtendedCatalog = false

export default function McpCatalog({
  search = '',
  installed,
  initialServerId,
  protocolInstallRequestId
}: {
  search?: string
  installed?: boolean
  initialServerId?: string
  protocolInstallRequestId?: string
}) {
  const { t } = useTranslation()
  const { status: accountStatus } = useOrgAccountSession()
  // 原条件仅检查部署模式，未登录也会显示组织目录并触发 401。
  const showPublicCatalog =
    accountStatus?.phase === 'signed-in' &&
    // (accountStatus.authMode === 'management-exchange' || accountStatus.authMode === 'management-oauth')
    accountStatus.authMode === 'management-java'
  const [activeTab, setActiveTab] = useState<CatalogTab>(installed ? 'mine' : 'discover')
  const [externalVisit, setExternalVisit] = useState(0)

  const changeTab = (value: string) => {
    setActiveTab(value as CatalogTab)
  }

  return (
    <Tabs value={activeTab} onValueChange={changeTab} className="flex h-full min-h-0 flex-col gap-0">
      <ResourceCatalogTabsList>
        <ResourceCatalogTab value="discover">{t('settings.mcp.discover')}</ResourceCatalogTab>
        {/* <ResourceCatalogTab value="providers">{t('settings.mcp.providers')}</ResourceCatalogTab> */}
        <ResourceCatalogTab value="mine">{t('settings.mcp.myServers')}</ResourceCatalogTab>
      </ResourceCatalogTabsList>

      <TabsContent value="discover" className={cn(catalogPanelClassName, 'flex flex-col')}>
        <Tabs
          key={String(showPublicCatalog)}
          defaultValue="builtin"
          variant="underline"
          activationMode="manual"
          className="min-h-0 flex-1 gap-0">
          <TabsList aria-label={t('settings.mcp.discover')} className="mx-6 shrink-0 gap-1">
            <TabsTrigger value="builtin" className={publicSubtabClassName}>
              {t('settings.mcp.systemBuiltin', { defaultValue: t('settings.mcp.builtinServers') })}
            </TabsTrigger>
            {showPublicCatalog && (
              <>
                <TabsTrigger value="connectors" className={publicSubtabClassName}>
                  {t('settings.mcp.publicConnectors')}
                </TabsTrigger>
                {/* MEA:external-knowledge-connectors 显式激活才查询，重复点击重新查询。 */}
                <TabsTrigger
                  value="external"
                  className={publicSubtabClassName}
                  onMouseDown={(event) => {
                    if (event.button === 0 && !event.ctrlKey) setExternalVisit((value) => value + 1)
                  }}>
                  {t('settings.mcp.externalKnowledge.title')}
                </TabsTrigger>
              </>
            )}
            {showExtendedCatalog && (
              <TabsTrigger value="marketplace" className={publicSubtabClassName}>
                {t('settings.mcp.marketplaces')}
              </TabsTrigger>
            )}
          </TabsList>
          <TabsContent value="builtin" className="min-h-0">
            <BuiltinMcpServerList variant="catalog" />
          </TabsContent>
          {showPublicCatalog && (
            <>
              <TabsContent value="connectors" className="min-h-0">
                <ScrollArea
                  className="h-full"
                  contentProps={{ className: cn(discoverContentClassName, 'flex min-h-full flex-col') }}>
                  <OrgConnectorList variant="catalog" search={search} />
                </ScrollArea>
              </TabsContent>
              <TabsContent value="external" className="min-h-0">
                <ScrollArea className="h-full" contentProps={{ className: discoverContentClassName }}>
                  <ExternalKnowledgeConnectorList visit={externalVisit} search={search} />
                </ScrollArea>
              </TabsContent>
            </>
          )}
          {showExtendedCatalog && (
            <TabsContent value="marketplace" className="min-h-0">
              <ScrollArea className="h-full" contentProps={{ className: discoverContentClassName }}>
                <McpMarketList variant="catalog" />
              </ScrollArea>
            </TabsContent>
          )}
        </Tabs>
      </TabsContent>

      <TabsContent value="mine" className={catalogPanelClassName}>
        <McpServersList
          variant="catalog"
          showTitle={false}
          catalogSearch={search}
          initialServerId={initialServerId}
          protocolInstallRequestId={protocolInstallRequestId}
        />
      </TabsContent>
    </Tabs>
  )
}
