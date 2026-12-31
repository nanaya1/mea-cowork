import { createFileRoute, redirect } from '@tanstack/react-router'

import SettingsPage from '@renderer/pages/settings/SettingsPage'
import { legacyCatalogSearch } from '@renderer/utils/legacyCatalogRoute'

// 布局路由：SettingsPage 作为布局组件，使用 Outlet 渲染子路由
export const Route = createFileRoute('/settings')({
  beforeLoad: ({ location }) => {
    const search = legacyCatalogSearch(location.href)
    if (search) throw redirect({ to: '/app/skills-connectors', search, replace: true })
  },
  component: SettingsPage
})
