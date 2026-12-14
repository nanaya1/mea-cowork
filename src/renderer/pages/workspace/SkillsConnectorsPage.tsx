import { Hammer, Link } from 'lucide-react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@cherrystudio/ui'
import {
  OrgSkillCatalogView,
  SkillCatalogDialogs,
  SkillCatalogHeaderActions,
  SkillCatalogView,
  SkillHubCatalogView
} from '@renderer/components/resourceCatalog/catalog'
import { CatalogHeaderSearch, CatalogHeaderContext } from '@renderer/components/resourceCatalog/CatalogHeaderControls'
import { useResourceCatalogController } from '@renderer/hooks/resourceCatalog'
import { useOrgSkills } from '@renderer/hooks/useOrgSkills'
import { usePersonalAccountDetails } from '@renderer/hooks/usePersonalAccountDetails'

interface SkillsConnectorsPageProps {
  connectorView: ReactNode
  // MEA: 外部跳转（智能/助手编辑弹窗）通过路由 search tab 参数定位二级 tab
  initialTab?: 'skill' | 'connector'
}

// [enterprise] 与连接器目录二级 tab 保持一致
const secondaryTabClassName =
  'h-10 flex-none rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1.5 font-medium text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent'

// 一级切换 tab：选中态反色（bg-foreground + text-background）。全局 .lucide 规则会把
// --muted-foreground 直接钉在 SVG 上，[&_.lucide]:text-inherit 让 icon 恢复继承 trigger 的当前色。
const primaryTabClassName =
  'h-8 flex-none gap-2 border-0 px-2.5 py-1.5 text-muted-foreground shadow-none hover:bg-muted/60 hover:text-foreground [&_.lucide]:text-inherit data-[state=active]:bg-foreground data-[state=active]:text-background data-[state=active]:shadow-none dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-foreground dark:data-[state=active]:text-background'

export default function SkillsConnectorsPage({ connectorView, initialTab }: SkillsConnectorsPageProps) {
  const { t } = useTranslation()
  // MEA: 显式 string 类型，保持 setActiveTab 与 Tabs onValueChange(value: string) 兼容
  const [activeTab, setActiveTab] = useState<string>(initialTab ?? 'skill')
  const [skillTab, setSkillTab] = useState('org')
  const [connectorHeader, setConnectorHeader] = useState<HTMLDivElement | null>(null)
  const [catalogSearch, setCatalogSearch] = useState('')
  const { data: account } = usePersonalAccountDetails()
  const activeSkillTab = !account && skillTab === 'org' ? 'skillhub' : skillTab
  const skillsCatalog = useOrgSkills(activeTab === 'skill' && activeSkillTab === 'org')
  const skillController = useResourceCatalogController('skill', { clientSideSkillSearch: true })

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="flex h-full min-h-0 flex-col gap-0">
      <header className="mt-4 flex h-(--navbar-height) shrink-0 items-center justify-between gap-4 px-6">
        <TabsList className="h-9 shrink-0 gap-1 bg-transparent p-0">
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
              <CatalogHeaderSearch value={catalogSearch} onValueChange={setCatalogSearch} />
            )}
            <SkillCatalogHeaderActions controller={skillController} showSearch={activeSkillTab === 'installed'} />
          </div>
        ) : (
          <div ref={setConnectorHeader} className="flex min-w-0 items-center gap-2" />
        )}
      </header>

      <TabsContent value="skill" className="flex min-h-0 flex-1 flex-col">
        <Tabs value={activeSkillTab} onValueChange={setSkillTab} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-6 h-11 shrink-0 justify-start gap-6 rounded-none bg-transparent p-0">
            {account && (
              <TabsTrigger value="org" className={secondaryTabClassName}>
                {t('marketplace.curated')}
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
          <TabsContent value="installed" className="flex min-h-0 flex-1 flex-col pt-5">
            <SkillCatalogView controller={skillController} secondary showDialogs={false} />
          </TabsContent>
        </Tabs>
      </TabsContent>
      <TabsContent value="connector" className="min-h-0 flex-1">
        <CatalogHeaderContext value={connectorHeader}>{connectorView}</CatalogHeaderContext>
      </TabsContent>
      <SkillCatalogDialogs controller={skillController} />
    </Tabs>
  )
}
