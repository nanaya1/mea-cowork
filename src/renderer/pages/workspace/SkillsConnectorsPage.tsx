import { Boxes, Hammer, Link } from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@cherrystudio/ui'
import {
  OrgSkillCatalogView,
  SkillCatalogDialogs,
  SkillCatalogHeaderActions,
  SkillCatalogView,
  SkillHubCatalogView
} from '@renderer/components/resourceCatalog/catalog'
import {
  CatalogHeaderSearch,
  CatalogHeaderContext,
  catalogTabsClass,
  catalogSecondaryListClass,
  secondaryTabClassName
} from '@renderer/components/resourceCatalog/CatalogHeaderControls'
import { useResourceCatalogController } from '@renderer/hooks/resourceCatalog'
import { ConnectorCatalogContext, useOrgConnectors } from '@renderer/hooks/useOrgConnectors'
import { useOrgSkills } from '@renderer/hooks/useOrgSkills'
import { usePersonalAccountDetails } from '@renderer/hooks/usePersonalAccountDetails'
import { openRoute } from '@renderer/services/mainWindowNavigation'

import EngineerCatalogPage from './EngineerCatalogPage'

interface SkillsConnectorsPageProps {
  connectorView: ReactNode
  // MEA: 外部跳转（智能/助手编辑弹窗）通过路由 search tab 参数定位一级页签
  initialTab?: 'skill' | 'connector' | 'engineer'
}

// 一级切换 tab：选中态反色（bg-foreground + text-background）。全局 .lucide 规则会把
// --muted-foreground 直接钉在 SVG 上，[&_.lucide]:text-inherit 让 icon 恢复继承 trigger 的当前色。
const primaryTabClassName =
  'h-8 flex-none gap-2 border-0 px-2.5 py-1.5 text-muted-foreground shadow-none hover:bg-muted/60 hover:text-foreground [&_.lucide]:text-inherit data-[state=active]:bg-foreground data-[state=active]:text-background data-[state=active]:shadow-none dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-foreground dark:data-[state=active]:text-background'

export default function SkillsConnectorsPage({ connectorView, initialTab }: SkillsConnectorsPageProps) {
  const { t } = useTranslation()
  // MEA: 显式 string 类型，保持 setActiveTab 与 Tabs onValueChange(value: string) 兼容
  const [activeTab, setActiveTab] = useState<string>(initialTab ?? 'engineer')
  const [skillTab, setSkillTab] = useState('org')
  const [connectorHeader, setConnectorHeader] = useState<HTMLDivElement | null>(null)
  const [engineerHeader, setEngineerHeader] = useState<HTMLDivElement | null>(null)
  const [catalogSearch, setCatalogSearch] = useState('')
  const { data: account } = usePersonalAccountDetails()
  const activeSkillTab = !account && skillTab === 'org' ? 'skillhub' : skillTab

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab)
  }, [initialTab])
  // resetKey 取账号名：登出/切换账号时清空目录，避免向新账号展示旧账号企业数据
  const accountResetKey = account?.username ?? ''
  const skillsCatalog = useOrgSkills(
    Boolean(account) && activeTab === 'skill' && (activeSkillTab === 'org' || activeSkillTab === 'installed'),
    { resetKey: accountResetKey }
  )
  // [enterprise] 连接器目录提升到页面级：一级页签切换卸载 McpCatalog 时保留数据，
  // 切回时即时回显（SkillHub 同款 stale-while-revalidate），不再整页重拉闪 loading
  const connectorsCatalog = useOrgConnectors(Boolean(account) && activeTab === 'connector', {
    resetKey: accountResetKey
  })
  const skillController = useResourceCatalogController('skill', {
    clientSideSkillSearch: true,
    onCreateSkillWithAgent: (skill) => openRoute('/app/new-task', { mode: 'agent', skillId: skill.id })
  })

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className={`${catalogTabsClass} h-full`}>
      <header className="mt-5 flex h-8 shrink-0 items-center justify-between gap-4 px-6">
        <TabsList className="h-8 shrink-0 gap-1 bg-transparent p-0">
          <TabsTrigger value="engineer" className={primaryTabClassName}>
            <Boxes className="size-3.5" />
            {t('workspace.resources.engineers')}
          </TabsTrigger>
          <TabsTrigger value="skill" className={primaryTabClassName}>
            <Hammer className="size-3.5" />
            {t('settings.skills.title')}
          </TabsTrigger>
          <TabsTrigger value="connector" className={primaryTabClassName}>
            <Link className="size-3.5" />
            {t('workspace.resources.connectors')}
          </TabsTrigger>
        </TabsList>
        {activeTab === 'skill' ? (
          <div className="flex min-w-0 items-center gap-2">
            {activeSkillTab !== 'installed' && (
              <CatalogHeaderSearch
                value={catalogSearch}
                onValueChange={setCatalogSearch}
                placeholder={t('workspace.resources.searchSkills')}
              />
            )}
            <SkillCatalogHeaderActions controller={skillController} showSearch={activeSkillTab === 'installed'} />
          </div>
        ) : activeTab === 'connector' ? (
          <div ref={setConnectorHeader} className="flex min-w-0 items-center gap-2" />
        ) : (
          <div ref={setEngineerHeader} className="flex min-w-0 items-center gap-2" />
        )}
      </header>

      <TabsContent value="skill" className="flex min-h-0 flex-1 flex-col">
        <Tabs value={activeSkillTab} onValueChange={setSkillTab} className={`${catalogTabsClass} flex-1`}>
          <TabsList className={`${catalogSecondaryListClass} px-6`}>
            {account && (
              <TabsTrigger value="org" className={secondaryTabClassName}>
                {t('title.marketplace')}
              </TabsTrigger>
            )}
            <TabsTrigger value="skillhub" className={secondaryTabClassName}>
              SkillHub
            </TabsTrigger>
            <TabsTrigger value="installed" className={secondaryTabClassName}>
              {t('workspace.skill_catalog.my_installed')}
            </TabsTrigger>
          </TabsList>
          {account && (
            <TabsContent value="org" className="flex min-h-0 flex-1 flex-col">
              <OrgSkillCatalogView search={catalogSearch} catalog={skillsCatalog} />
            </TabsContent>
          )}
          <TabsContent value="skillhub" className="flex min-h-0 flex-1 flex-col">
            <SkillHubCatalogView search={catalogSearch} />
          </TabsContent>
          <TabsContent value="installed" className="flex min-h-0 flex-1 flex-col">
            <SkillCatalogView controller={skillController} catalog={skillsCatalog} secondary showDialogs={false} />
          </TabsContent>
        </Tabs>
      </TabsContent>
      <TabsContent value="connector" className="min-h-0 flex-1">
        <ConnectorCatalogContext value={connectorsCatalog}>
          <CatalogHeaderContext value={connectorHeader}>{connectorView}</CatalogHeaderContext>
        </ConnectorCatalogContext>
      </TabsContent>
      <TabsContent value="engineer" className="min-h-0 flex-1">
        <CatalogHeaderContext value={engineerHeader}>
          <EngineerCatalogPage />
        </CatalogHeaderContext>
      </TabsContent>
      <SkillCatalogDialogs controller={skillController} />
    </Tabs>
  )
}
