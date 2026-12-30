import { createFileRoute } from '@tanstack/react-router'
import * as z from 'zod'

import McpCatalog from '@renderer/pages/settings/McpSettings/McpCatalog'
import SkillsConnectorsPage from '@renderer/pages/workspace/SkillsConnectorsPage'

// MEA: 智能/助手编辑弹窗等场景需要直接落到「技能」「连接器」或「工程师」页签，
// 通过 tab search 参数定位；无参数时默认打开「工程师」tab。
export const skillsConnectorsSearchSchema = z.object({
  tab: z.enum(['skill', 'connector', 'engineer']).optional(),
  connectorView: z.enum(['builtin', 'marketplace', 'providers', 'installed']).optional(),
  serverId: z.string().optional(),
  protocolInstallRequestId: z.uuid().optional(),
  connectorProvider: z.enum(['bailian', 'modelscope']).optional()
})

export type SkillsConnectorsSearch = z.infer<typeof skillsConnectorsSearchSchema>

export const Route = createFileRoute('/app/skills-connectors')({
  validateSearch: (search) => skillsConnectorsSearchSchema.parse(search),
  component: SkillsConnectorsRouteComponent
})

function SkillsConnectorsRouteComponent() {
  // MEA: 从路由 search 读取 tab 定位参数，传给页面做初始二级 tab。
  // key 按 tab 取值：页面实例复用（KeepAlive / 重复跳转换参数）时也能落到目标 tab。
  const { tab, connectorView, connectorProvider, serverId, protocolInstallRequestId } = Route.useSearch()
  return (
    <SkillsConnectorsPage
      key={JSON.stringify([tab, connectorView, connectorProvider, serverId])}
      connectorView={
        <McpCatalog
          initialProvider={connectorProvider}
          initialServerId={serverId}
          installed={connectorView === 'installed' || !!protocolInstallRequestId || !!serverId}
          protocolInstallRequestId={protocolInstallRequestId}
        />
      }
      initialTab={tab ?? (connectorView || serverId || protocolInstallRequestId ? 'connector' : undefined)}
    />
  )
}
