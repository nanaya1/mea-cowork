import { use, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Dialog, DialogContent, DialogTitle, Tabs, TabsContent, TabsList, TabsTrigger } from '@cherrystudio/ui'
import {
  CatalogAddButton,
  CatalogHeaderContext,
  CatalogHeaderSearch,
  catalogTabsClass,
  catalogSecondaryListClass,
  secondaryTabClassName
} from '@renderer/components/resourceCatalog/CatalogHeaderControls'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useOrgConnectors } from '@renderer/hooks/useOrgConnectors'
import { usePersonalAccountDetails } from '@renderer/hooks/usePersonalAccountDetails'
import MarketplaceMcpProvider from '@renderer/pages/marketplace/MarketplaceMcpProvider'
import { type ProviderConfig, providers } from '@renderer/pages/marketplace/providers/config'
import { getProviderDisplayName } from '@renderer/utils/mcpDiscovery'

import { McpImportDialog } from './AddMcpServerModal'
import McpServersList from './McpServersList'
import OrgConnectorList from './OrgConnectorList'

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
  // const [filter, setFilter] = useState('all')
  const [featuredSearch, setFeaturedSearch] = useState('')
  const [installedSearch, setInstalledSearch] = useState('')
  const { data: account } = usePersonalAccountDetails()
  const [selectedTab, setSelectedTab] = useState(installed ? 'mine' : 'org')
  const activeTab = account ? selectedTab : 'mine'
  const connectorsCatalog = useOrgConnectors(activeTab === 'org')
  const [selectedProvider, setSelectedProvider] = useState<ProviderConfig | null>(
    () => providers.find(({ key }) => key === initialProvider) ?? null
  )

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
              {t('marketplace.curated')}
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="mine" className={secondaryTabClassName}>
            {/* {t('workspace.skill_catalog.my_installed')} */}
            {t('settings.mcp.registryOptions.custom')}
          </TabsTrigger>
        </TabsList>
        {/* MEA:mcp-connector-discovery 暂停展示精选状态筛选，默认显示全部。
        {activeTab === 'org' && (
          <select
            className="ml-auto h-8 rounded-lg border border-border bg-background px-2 text-sm"
            aria-label={t('settings.mcp.connector.status')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{t('common.all')}</option>
            <option value="connected">{t('settings.mcp.runtimeStatus.connected')}</option>
            <option value="disconnected">{t('settings.mcp.connector.disconnected')}</option>
          </select>
        )}
        */}
        {headerTarget ? (
          createPortal(actions, headerTarget)
        ) : (
          <div className="flex min-w-0 items-center gap-2">{actions}</div>
        )}
      </div>

      {account ? (
        <TabsContent value="org" className="min-h-0 flex-1">
          <OrgConnectorList variant="catalog" catalog={connectorsCatalog} searchText={featuredSearch} />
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
