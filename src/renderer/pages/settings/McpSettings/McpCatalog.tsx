import { use, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogContent,
  DialogTitle,
  ScrollArea,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@cherrystudio/ui'
import {
  CatalogAddButton,
  CatalogHeaderContext,
  CatalogHeaderSearch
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

const primaryTabClassName =
  'h-10 flex-none rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1.5 font-medium text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent'

export default function McpCatalog({ initialProvider }: { initialProvider?: string }) {
  const { t } = useTranslation()
  const { mcpServers, addMcpServer } = useMcpServers()
  const headerTarget = use(CatalogHeaderContext)
  const [importOpen, setImportOpen] = useState(false)
  const [featuredSearch, setFeaturedSearch] = useState('')
  const [installedSearch, setInstalledSearch] = useState('')
  const { data: account } = usePersonalAccountDetails()
  const [selectedTab, setSelectedTab] = useState('org')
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
      />
      <CatalogAddButton aria-haspopup="dialog" onClick={() => setImportOpen(true)}>
        {t('workspace.resources.addConnector')}
      </CatalogAddButton>
    </>
  )

  return (
    <Tabs value={activeTab} onValueChange={setSelectedTab} className="flex h-full min-h-0 flex-col gap-0">
      <div className="flex shrink-0 items-center justify-between gap-4 px-6 pt-5">
        <TabsList className="h-11 gap-6 rounded-none bg-transparent p-0">
          {account ? (
            <TabsTrigger value="org" className={primaryTabClassName}>
              {t('marketplace.curated')}
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="mine" className={primaryTabClassName}>
            {t('workspace.skill_catalog.my_installed')}
          </TabsTrigger>
        </TabsList>
        {headerTarget ? (
          createPortal(actions, headerTarget)
        ) : (
          <div className="flex min-w-0 items-center gap-2">{actions}</div>
        )}
      </div>

      {account ? (
        <TabsContent value="org" className="min-h-0 flex-1">
          <ScrollArea className="@container/mcp-discover h-full" contentProps={{ className: 'px-6 py-5' }}>
            <OrgConnectorList variant="catalog" catalog={connectorsCatalog} searchText={featuredSearch} />
          </ScrollArea>
        </TabsContent>
      ) : null}

      <TabsContent value="mine" className="min-h-0 flex-1">
        <McpServersList variant="catalog" showTitle={false} catalogSearch={installedSearch} />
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
