import { use, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button, Dialog, DialogContent, DialogTitle, Tabs, TabsContent, TabsList, TabsTrigger } from '@cherrystudio/ui'
import {
  CatalogAddButton,
  CatalogHeaderContext,
  CatalogHeaderSearch,
  catalogTabsClass,
  catalogSecondaryListClass,
  secondaryTabClassName
} from '@renderer/components/resourceCatalog/CatalogHeaderControls'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { ConnectorCatalogContext, useOrgConnectors } from '@renderer/hooks/useOrgConnectors'
import { usePersonalAccountDetails } from '@renderer/hooks/usePersonalAccountDetails'
import MarketplaceMcpProvider from '@renderer/pages/marketplace/MarketplaceMcpProvider'
import { type ProviderConfig, providers } from '@renderer/pages/marketplace/providers/config'
import { getProviderDisplayName } from '@renderer/utils/mcpDiscovery'

import { McpImportDialog } from './AddMcpServerModal'
import McpServersList from './McpServersList'
import OrgConnectorList from './OrgConnectorList'

const connectionFilters = [
  ['all', 'common.all'],
  ['connected', 'settings.mcp.runtimeStatus.connected'],
  ['disconnected', 'settings.mcp.connector.disconnected']
] as const

interface McpCatalogProps {
  initialProvider?: string
  initialServerId?: string
  installed?: boolean
  protocolInstallRequestId?: string
}

export default function McpCatalog({
  initialProvider,
  initialServerId,
  installed,
  protocolInstallRequestId
}: McpCatalogProps) {
  const { t } = useTranslation()
  const { mcpServers, addMcpServer } = useMcpServers()
  const headerTarget = use(CatalogHeaderContext)
  const [importOpen, setImportOpen] = useState(false)
  const [filter, setFilter] = useState<(typeof connectionFilters)[number][0]>('all')
  const [featuredSearch, setFeaturedSearch] = useState('')
  const [installedSearch, setInstalledSearch] = useState('')
  const { data: account } = usePersonalAccountDetails()
  const [selectedTab, setSelectedTab] = useState(installed ? 'mine' : 'org')
  const activeTab = account ? selectedTab : 'mine'
  // [enterprise] 页面级提升的同一 catalog 实例（避免一级页签切换丢数据重拉）；
  // 独立使用（测试等无 Provider 场景）回退到内部 hook
  const hoistedCatalog = use(ConnectorCatalogContext)
  const internalCatalog = useOrgConnectors(hoistedCatalog ? false : activeTab === 'org')
  const connectorsCatalog = hoistedCatalog ?? internalCatalog
  const [selectedProvider, setSelectedProvider] = useState<ProviderConfig | null>(
    () => providers.find(({ key }) => key === initialProvider) ?? null
  )

  useEffect(() => {
    if (installed || initialServerId || protocolInstallRequestId) setSelectedTab('mine')
  }, [initialServerId, installed, protocolInstallRequestId])

  const actions = (
    <>
      <CatalogHeaderSearch
        value={activeTab === 'org' ? featuredSearch : installedSearch}
        onValueChange={activeTab === 'org' ? setFeaturedSearch : setInstalledSearch}
        aria-label={t('settings.mcp.search.tooltip')}
        placeholder={t('workspace.resources.searchConnectors')}
      />
      <CatalogAddButton aria-haspopup="dialog" onClick={() => setImportOpen(true)}>
        {t('workspace.resources.addConnector')}
      </CatalogAddButton>
    </>
  )

  return (
    <Tabs value={activeTab} onValueChange={setSelectedTab} className={`${catalogTabsClass} h-full`}>
      <div className="flex shrink-0 items-center justify-between gap-4 px-6">
        <TabsList className={catalogSecondaryListClass}>
          {account ? (
            <TabsTrigger value="org" className={secondaryTabClassName}>
              {t('title.marketplace')}
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="mine" className={secondaryTabClassName}>
            {/* {t('workspace.skill_catalog.my_installed')} */}
            {t('workspace.resources.myConnectors')}
          </TabsTrigger>
        </TabsList>
        {headerTarget ? (
          createPortal(actions, headerTarget)
        ) : (
          <div className="flex min-w-0 items-center gap-2">{actions}</div>
        )}
      </div>

      {account ? (
        <TabsContent value="org" className="flex min-h-0 flex-1 flex-col">
          <div role="tablist" aria-label={t('settings.mcp.connector.status')} className="mb-4 flex shrink-0 gap-1 px-6">
            {connectionFilters.map(([id, label]) => (
              <Button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                variant={filter === id ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 rounded-md px-3 font-normal"
                onClick={() => setFilter(id)}>
                {t(label)}
              </Button>
            ))}
          </div>
          <OrgConnectorList variant="catalog" filter={filter} catalog={connectorsCatalog} searchText={featuredSearch} />
        </TabsContent>
      ) : null}

      <TabsContent value="mine" className="min-h-0 flex-1">
        <McpServersList
          variant="catalog"
          showTitle={false}
          catalogSearch={installedSearch}
          initialServerId={initialServerId}
          protocolInstallRequestId={protocolInstallRequestId}
        />
      </TabsContent>

      {importOpen && (
        <McpImportDialog
          visible
          onClose={() => setImportOpen(false)}
          existingServers={mcpServers}
          addMcpServer={addMcpServer}
        />
      )}

      <Dialog open={Boolean(selectedProvider)} onOpenChange={(open) => !open && setSelectedProvider(null)}>
        <DialogContent
          size="xl"
          showCloseButton={false}
          className="max-h-[80vh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0">
          {selectedProvider && (
            <>
              <DialogTitle className="sr-only">{getProviderDisplayName(selectedProvider, t)}</DialogTitle>
              <MarketplaceMcpProvider
                provider={selectedProvider}
                existingServers={mcpServers}
                onBack={() => setSelectedProvider(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </Tabs>
  )
}
