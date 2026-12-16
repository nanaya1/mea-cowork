import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import SettingsPage from '@renderer/pages/settings/SettingsPage'

import { skillsConnectorsSearchSchema } from '../../app/skills-connectors'
import { Route as SettingsRoute } from '../../settings'
import { Route } from '../mcp'
import { redirectToMcpServers } from '../mcp.index'
import { redirectToMcpProvider } from '../mcp/$'
import { redirectToMcpCatalog } from '../mcp/builtin'
import { redirectToMcpSources } from '../mcp/marketplaces'
import { Route as ServersRoute } from '../mcp/servers'
import { Route as DetailRoute } from '../mcp/settings.$serverId'

vi.mock('@cherrystudio/ui', async (importOriginal) => importOriginal())
vi.mock('@renderer/pages/settings/McpSettings/McpServersList', () => ({ default: () => <h1>Server content</h1> }))
vi.mock('@renderer/pages/settings/McpSettings/McpSettings', () => ({ default: () => <h1>Server details</h1> }))
vi.mock('@renderer/pages/workspace/SkillsConnectorsPage', () => ({ default: () => null }))
vi.mock('@renderer/pages/settings/McpSettings/McpCatalog', () => ({ default: () => null }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: vi.fn().mockResolvedValue(undefined) } }))

function createMcpRouter(initialEntry: string) {
  const root = createRootRoute()
  const settings = createRoute({
    getParentRoute: () => root,
    path: '/settings',
    component: SettingsPage,
    beforeLoad: SettingsRoute.options.beforeLoad
  })
  const skills = createRoute({ getParentRoute: () => settings, path: 'skills/$' })
  const prompts = createRoute({
    getParentRoute: () => settings,
    path: 'prompts',
    component: () => <h1>Prompt content</h1>
  })
  const mcp = createRoute({ getParentRoute: () => settings, path: '/mcp', component: Route.options.component })
  const index = createRoute({ getParentRoute: () => mcp, path: '/', beforeLoad: redirectToMcpServers })
  const servers = createRoute({
    getParentRoute: () => mcp,
    path: 'servers',
    validateSearch: ServersRoute.options.validateSearch,
    component: ServersRoute.options.component
  })
  const detail = createRoute({
    getParentRoute: () => mcp,
    path: 'settings/$serverId',
    validateSearch: DetailRoute.options.validateSearch,
    component: DetailRoute.options.component
  })
  const builtin = createRoute({
    getParentRoute: () => mcp,
    path: 'builtin',
    beforeLoad: redirectToMcpCatalog
  })
  const markets = createRoute({
    getParentRoute: () => mcp,
    path: 'marketplaces',
    beforeLoad: redirectToMcpSources
  })
  const provider = createRoute({
    getParentRoute: () => mcp,
    path: '$',
    beforeLoad: ({ params }) => redirectToMcpProvider(params._splat)
  })
  const marketplace = createRoute({
    getParentRoute: () => root,
    path: '/app/skills-connectors',
    validateSearch: (search) => skillsConnectorsSearchSchema.parse(search),
    component: () => <h1>Connector content</h1>
  })
  return createRouter({
    routeTree: root.addChildren([
      settings.addChildren([skills, prompts, mcp.addChildren([index, servers, detail, builtin, markets, provider])]),
      marketplace
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] })
  })
}

beforeEach(async () => {
  await i18next.changeLanguage('en-us')
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Legacy catalog navigation', () => {
  it('keeps unrelated settings accessible', async () => {
    const router = createMcpRouter('/settings/prompts')
    await router.load()
    render(<RouterProvider router={router} />)
    expect(await screen.findByRole('heading', { name: 'Prompt content' })).toBeVisible()
  })

  it.each([
    ['/settings/skills', { tab: 'skill' }],
    ['/settings/skills/writer?scope=system', { tab: 'skill' }],
    ['/settings/mcp', { tab: 'connector', connectorView: 'installed' }],
    ['/settings/mcp/servers?protocolInstallRequestId=invalid', { tab: 'connector', connectorView: 'installed' }],
    ['/settings/mcp/servers', { tab: 'connector', connectorView: 'installed' }],
    ['/settings/mcp/npx-search', { tab: 'connector' }],
    ['/settings/mcp/mcp-install', { tab: 'connector' }],
    ['/settings/mcp/settings/a%2Fb?autoEnable=true', { tab: 'connector', connectorView: 'installed', serverId: 'a/b' }],
    [
      '/settings/mcp/servers?protocolInstallRequestId=ef61e374-b9a4-45ad-b740-5ab5bf5fce90',
      { tab: 'connector', connectorView: 'installed', protocolInstallRequestId: 'ef61e374-b9a4-45ad-b740-5ab5bf5fce90' }
    ],
    ['/settings/mcp/builtin', { tab: 'connector', connectorView: 'builtin' }],
    ['/settings/mcp/marketplaces', { tab: 'connector', connectorView: 'marketplace' }],
    ['/settings/mcp/bailian', { tab: 'connector', connectorView: 'providers', connectorProvider: 'bailian' }],
    ['/settings/mcp/modelscope', { tab: 'connector', connectorView: 'providers', connectorProvider: 'modelscope' }]
  ])('opens the workspace catalog for %s', async (path, search) => {
    const router = createMcpRouter(path)
    await router.load()
    render(<RouterProvider router={router} />)
    expect(await screen.findByRole('heading', { name: 'Connector content' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/app/skills-connectors')
    expect(router.state.location.search).toEqual(search)
  })
})
