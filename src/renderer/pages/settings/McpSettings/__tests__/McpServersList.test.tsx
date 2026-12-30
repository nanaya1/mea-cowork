import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CatalogHeaderContext } from '@renderer/components/resourceCatalog/CatalogHeaderControls'
import { toast } from '@renderer/services/toast'
import type { ProtocolMcpInstallRequest, ProtocolMcpServerInstall } from '@shared/data/types/mcpProtocolInstall'
import type { McpServer } from '@shared/data/types/mcpServer'
import { BuiltinMcpServerNames } from '@shared/utils/mcp'

import McpCatalog from '../McpCatalog'
import McpServersList from '../McpServersList'

const mocks = vi.hoisted(() => ({
  addMcpServer: vi.fn(),
  ipcRequest: vi.fn(),
  navigate: vi.fn(),
  quickCreateOnCreate: undefined as undefined | ((dto: unknown) => Promise<void>),
  pendingProtocolInstalls: [] as ProtocolMcpInstallRequest[],
  protocolInstallRequestId: 'request-1',
  refetch: vi.fn(),
  servers: [] as McpServer[]
}))

vi.mock('@cherrystudio/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    useDndReorder: () => ({ onSortEnd: vi.fn() })
  }
})

vi.mock('@renderer/hooks/usePersonalAccountDetails', () => ({
  usePersonalAccountDetails: () => ({ data: { username: 'test' } })
}))
vi.mock('@renderer/hooks/useOrgConnectors', () => ({
  useOrgConnectors: () => ({
    connectors: [{ slug: 'weather', name: 'Weather', description: 'Daily forecast', config: {} }],
    installing: new Set()
  })
}))
vi.mock('@renderer/pages/marketplace/MarketplaceMcpProvider', () => ({ default: () => null }))

vi.mock('@renderer/hooks/useMcpServer', () => ({
  useMcpServers: () => ({
    mcpServers: mocks.servers,
    addMcpServer: mocks.addMcpServer,
    reorderMcpServers: vi.fn(),
    refetch: mocks.refetch
  })
}))

vi.mock('@renderer/ipc', () => ({
  ipcApi: { request: mocks.ipcRequest }
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
  useMatches: () => [
    { routeId: '/settings/mcp/servers', search: { protocolInstallRequestId: mocks.protocolInstallRequestId } }
  ]
}))

vi.mock('@renderer/pages/settings/DependenciesSettings/EnvironmentDependencies', () => ({ default: () => null }))
vi.mock('@renderer/components/LazyCodeEditor', () => ({
  LazyCodeEditor: ({ language }: { language: string }) => <textarea aria-label={language} />
}))
vi.mock('../QuickCreateMcpServerDialog', () => ({
  default: ({ onCreate }: { onCreate: (dto: unknown) => Promise<void> }) => {
    mocks.quickCreateOnCreate = onCreate
    return null
  }
}))
vi.mock('../McpSettings', () => ({
  default: ({ serverId, autoEnable }: { serverId: string; autoEnable?: boolean }) => (
    <h2>
      {autoEnable ? 'Confirm' : 'Edit'} {serverId}
    </h2>
  )
}))
vi.mock('../McpServerCard', () => ({ default: ({ server }: { server: McpServer }) => <span>{server.name}</span> }))

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<object>()
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, values?: { name?: string }) =>
        ({
          'settings.mcp.exportAsJson': 'Export as JSON',
          'settings.mcp.exportFailed': 'Failed to export MCP servers',
          'settings.mcp.exportDuplicateName': `Cannot export MCP servers with duplicate names: ${values?.name}`,
          'common.add': 'Add',
          'workspace.resources.addConnector': 'Add Connector',
          'settings.mcp.search.tooltip': 'Search MCP servers',
          'common.no_results': 'No results'
        })[key] ?? key
    })
  }
})

const protocolServers: ProtocolMcpServerInstall[] = [
  {
    name: 'first-server',
    type: 'stdio',
    command: 'npx',
    installSource: 'protocol',
    isActive: false,
    isTrusted: false,
    installedAt: 1
  },
  {
    name: 'second-server',
    type: 'stdio',
    command: 'uvx',
    installSource: 'protocol',
    isActive: false,
    isTrusted: false,
    installedAt: 2
  }
]

describe('McpServersList protocol install', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.servers = []
    mocks.protocolInstallRequestId = 'request-1'
    mocks.pendingProtocolInstalls = [{ requestId: 'request-1', servers: protocolServers }]
    mocks.ipcRequest.mockImplementation(async (route: string, input?: { requestId: string }) => {
      if (route === 'mcp.protocol_install.list_pending') {
        return mocks.pendingProtocolInstalls
      }

      const request = mocks.pendingProtocolInstalls.find(({ requestId }) => requestId === input?.requestId)
      if (route === 'mcp.protocol_install.install') {
        if (!request) throw new Error('request not found')
        mocks.pendingProtocolInstalls = mocks.pendingProtocolInstalls.filter(
          ({ requestId }) => requestId !== input?.requestId
        )
        return request.servers.map((server) => ({ ...server, id: `${server.name}-id` }))
      }

      if (route === 'mcp.protocol_install.cancel') {
        mocks.pendingProtocolInstalls = mocks.pendingProtocolInstalls.filter(
          ({ requestId }) => requestId !== input?.requestId
        )
        return undefined
      }

      throw new Error(`unexpected route: ${route}`)
    })
    mocks.refetch.mockResolvedValue(undefined)
    mocks.addMcpServer.mockResolvedValue({ id: 'created-server-id' })
  })

  it('shows only the shared filters and combines them with the connector search', async () => {
    const user = userEvent.setup()
    mocks.pendingProtocolInstalls = []
    mocks.servers = [
      { id: 'one', name: 'Local calendar', type: 'stdio', isActive: true },
      { id: 'two', name: 'Builtin calendar', type: 'stdio', isActive: false, installSource: 'builtin' },
      { id: 'three', name: 'Weather', type: 'sse', isActive: true }
    ]
    render(<McpServersList variant="catalog" catalogSearch="calendar" />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'common.all',
      'common.enabled',
      'library.config.tools.inactive_badge',
      'workspace.skillsConnectors.sources.builtin'
    ])
    await user.click(tabs[1])
    expect(screen.getByText('Local calendar')).toBeVisible()
    expect(screen.queryByText('Weather')).not.toBeInTheDocument()
    expect(screen.queryByText('Builtin calendar')).not.toBeInTheDocument()
    for (const tab of [tabs[2], tabs[3]]) {
      await user.click(tab)
      expect(screen.getByText('Builtin calendar')).toBeVisible()
      expect(screen.queryByText('Local calendar')).not.toBeInTheDocument()
    }
  })

  it('keeps the connector catalog open after quick creation', async () => {
    render(<McpServersList variant="catalog" />)

    await waitFor(() => expect(mocks.quickCreateOnCreate).toBeDefined())
    await mocks.quickCreateOnCreate!({ name: 'created-server' })

    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('opens the editor after quick creation from settings', async () => {
    render(<McpServersList />)

    await waitFor(() => expect(mocks.quickCreateOnCreate).toBeDefined())
    await mocks.quickCreateOnCreate!({ name: 'created-server' })

    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/settings/mcp/settings/created-server-id' })
  })

  it('opens linked server details in the signed-in catalog without requesting activation', async () => {
    mocks.pendingProtocolInstalls = []
    mocks.servers = protocolServers.map((server) => ({ ...server, id: server.name }))
    render(<McpCatalog installed initialServerId="first-server" />)
    expect(await screen.findByRole('heading', { name: 'Edit first-server' })).toBeVisible()
    expect(screen.getByRole('dialog')).toHaveClass('flex', 'flex-col', 'h-fit', 'max-h-[80vh]')
  })

  it('opens a marketplace connector by serverId even though catalog listings hide it', async () => {
    mocks.pendingProtocolInstalls = []
    mocks.servers = [
      {
        ...protocolServers[0],
        id: 'marketplace-server',
        name: 'Marketplace connector',
        reference: 'cowork-resource:mcp:source:42'
      }
    ]

    render(<McpCatalog installed initialServerId="marketplace-server" />)

    expect(await screen.findByRole('heading', { name: 'Edit marketplace-server' })).toBeVisible()
  })

  it('opens run confirmation for the last installed connector inside the catalog', async () => {
    const user = userEvent.setup()
    mocks.refetch.mockImplementationOnce(async () => {
      mocks.servers = protocolServers.map((server) => ({ ...server, id: `${server.name}-id` }))
    })
    render(<McpCatalog installed protocolInstallRequestId="request-1" />)
    await user.click(await screen.findByRole('button', { name: 'settings.mcp.install' }))
    expect(await screen.findByRole('heading', { name: 'Confirm second-server-id' })).toBeVisible()
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('waits for install confirmation, creates in order, and requests run confirmation for the last server', async () => {
    const user = userEvent.setup()
    render(<McpServersList />)

    expect(await screen.findByText('first-server')).toBeInTheDocument()
    expect(screen.getByText('second-server')).toBeInTheDocument()
    expect(mocks.ipcRequest).toHaveBeenCalledWith('mcp.protocol_install.list_pending')

    await user.click(screen.getByRole('button', { name: 'settings.mcp.install' }))

    await waitFor(() =>
      expect(mocks.ipcRequest).toHaveBeenCalledWith('mcp.protocol_install.install', { requestId: 'request-1' })
    )
    expect(mocks.refetch).toHaveBeenCalledOnce()
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/settings/mcp/settings/$serverId',
        params: { serverId: 'second-server-id' },
        search: { autoEnable: 'true' }
      })
    )
  })

  it('restores a pending request after remount and removes it only after cancellation', async () => {
    const user = userEvent.setup()
    const view = render(<McpServersList />)

    expect(await screen.findByText('first-server')).toBeInTheDocument()
    view.unmount()
    render(<McpServersList />)
    expect(await screen.findByText('first-server')).toBeInTheDocument()
    expect(mocks.ipcRequest.mock.calls.filter(([route]) => route === 'mcp.protocol_install.list_pending')).toHaveLength(
      2
    )

    await user.click(screen.getByRole('button', { name: 'common.cancel' }))
    await waitFor(() =>
      expect(mocks.ipcRequest).toHaveBeenCalledWith('mcp.protocol_install.cancel', { requestId: 'request-1' })
    )
    expect(screen.queryByText('first-server')).not.toBeInTheDocument()
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('retains the canceled request through its exit before showing the next request', async () => {
    const getComputedStyle = window.getComputedStyle
    const styleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      const styles = getComputedStyle(element)
      return new Proxy(styles, {
        get(target, property, receiver) {
          if (property === 'animationName') return element.getAttribute('data-state') === 'closed' ? 'exit' : 'enter'
          if (property === 'display') return 'grid'
          return Reflect.get(target, property, receiver)
        }
      })
    })
    mocks.pendingProtocolInstalls.push({
      requestId: 'request-2',
      servers: [{ ...protocolServers[0], name: 'queued-server' }]
    })
    const user = userEvent.setup()
    try {
      render(<McpServersList />)
      await screen.findByText('first-server')
      const closingDialog = screen.getByRole('dialog')

      await user.click(screen.getByRole('button', { name: 'common.cancel' }))

      expect(closingDialog).toBeInTheDocument()
      expect(closingDialog).toHaveAttribute('data-state', 'closed')
      expect(closingDialog).toHaveTextContent('first-server')
      expect(screen.queryByText('queued-server')).not.toBeInTheDocument()
      expect(await screen.findByText('queued-server')).toBeInTheDocument()
      expect(closingDialog).not.toBeInTheDocument()
    } finally {
      styleSpy.mockRestore()
    }
  })

  it('keeps a new request queued until the current install completes', async () => {
    const user = userEvent.setup()
    let resolveInstall!: (servers: McpServer[]) => void
    const installRequest = new Promise<McpServer[]>((resolve) => {
      resolveInstall = resolve
    })
    const request = mocks.ipcRequest.getMockImplementation()!
    mocks.ipcRequest.mockImplementation((route: string, input?: { requestId: string }) =>
      route === 'mcp.protocol_install.install' ? installRequest : request(route, input)
    )

    const view = render(<McpServersList />)
    expect(await screen.findByText('first-server')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'settings.mcp.install' }))

    mocks.pendingProtocolInstalls = [
      ...mocks.pendingProtocolInstalls,
      {
        requestId: 'request-2',
        servers: [
          {
            name: 'queued-server',
            type: 'stdio',
            command: 'node',
            installSource: 'protocol',
            isActive: false,
            isTrusted: false,
            installedAt: 3
          }
        ]
      }
    ]
    mocks.protocolInstallRequestId = 'request-2'
    view.rerender(<McpServersList />)

    await waitFor(() =>
      expect(
        mocks.ipcRequest.mock.calls.filter(([route]) => route === 'mcp.protocol_install.list_pending')
      ).toHaveLength(2)
    )
    expect(screen.queryByText('queued-server')).not.toBeInTheDocument()

    mocks.pendingProtocolInstalls = mocks.pendingProtocolInstalls.filter(({ requestId }) => requestId !== 'request-1')
    await act(async () => resolveInstall(protocolServers.map((server) => ({ ...server, id: `${server.name}-id` }))))

    expect(await screen.findByText('queued-server')).toBeInTheDocument()
    expect(mocks.navigate).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'common.cancel' }))
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/settings/mcp/settings/$serverId',
        params: { serverId: 'second-server-id' },
        search: { autoEnable: 'true' }
      })
    )
  })
})

describe('MCP JSON export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.servers = []
    mocks.ipcRequest.mockResolvedValue([])
    Object.assign(window.api.file, { save: vi.fn() })
  })

  it('keeps JSON import in the header and searches featured and installed connectors independently', async () => {
    const user = userEvent.setup()
    mocks.servers = [
      { id: 'user', name: 'Calendar', type: 'stdio', command: 'node', isActive: false },
      { id: 'featured', name: 'Managed', type: 'sse', reference: 'cowork-resource:mcp:source:42', isActive: true }
    ]
    render(<div role="banner" />)
    const target = screen.getByRole('banner')
    const header = within(target)
    render(
      <CatalogHeaderContext value={target}>
        <McpCatalog />
      </CatalogHeaderContext>
    )
    const search = header.getByRole('textbox', { name: 'Search MCP servers' })
    const openImport = async () => {
      await user.click(header.getByRole('button', { name: 'Add Connector' }))
      const dialog = screen.getByRole('dialog', { name: 'Add Connector' })
      expect(within(dialog).getByRole('textbox', { name: 'json' })).toBeVisible()
      await user.keyboard('{Escape}')
      await waitFor(() => expect(dialog).not.toBeInTheDocument())
    }
    await user.type(search, 'Calendar')
    expect(screen.queryByText('Weather')).not.toBeInTheDocument()
    expect(screen.getByText('No results')).toBeVisible()
    await user.click(header.getByRole('button', { name: 'common.clear' }))
    await user.type(search, 'forecast')
    expect(screen.getByText('Weather')).toBeVisible()
    await openImport()
    await user.click(screen.getByRole('tab', { name: 'workspace.resources.myConnectors' }))
    expect(screen.queryByText('Managed')).not.toBeInTheDocument()
    expect(search).toHaveValue('')
    await user.type(search, 'unmatched')
    expect(await screen.findByText('No results')).toBeVisible()
    await user.click(header.getByRole('button', { name: 'common.clear' }))
    await waitFor(() => expect(screen.queryByText('No results')).not.toBeInTheDocument())
    await openImport()
    await user.click(screen.getByRole('tab', { name: 'title.marketplace' }))
    expect(search).toHaveValue('forecast')
  })

  it.each(['雪浪工匠', 'MEA Cowork'])('finds installed built-ins by provider %s', async (query) => {
    const user = userEvent.setup()
    mocks.servers = [
      {
        id: 'builtin',
        name: 'Calendar',
        type: 'stdio',
        isActive: true,
        installSource: 'builtin',
        provider: 'MEA Cowork'
      },
      { id: 'user', name: 'Other', type: 'stdio', isActive: false }
    ]
    render(<McpServersList />)
    await user.click(screen.getByRole('button', { name: 'Search MCP servers' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search MCP servers' }), query)
    await waitFor(() => expect(screen.queryByText('Other')).not.toBeInTheDocument())
    expect(screen.getByText('Calendar')).toBeVisible()
  })

  it('disables export for builtins only and exports the complete list when search hides every row', async () => {
    const user = userEvent.setup()
    const save = vi.spyOn(window.api.file, 'save').mockResolvedValue(null)
    mocks.servers = [{ id: 'builtin', name: BuiltinMcpServerNames.filesystem, type: 'stdio', isActive: true }]
    const view = render(<McpServersList />)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('button', { name: 'Export as JSON' })).toBeDisabled()
    await user.keyboard('{Escape}')
    mocks.servers = [{ id: 'user', name: 'User server', type: 'stdio', command: 'node', isActive: false }]
    view.rerender(<McpServersList />)
    await user.click(screen.getByRole('button', { name: 'Search MCP servers' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search MCP servers' }), 'no matching server')
    expect(await screen.findByText('No results')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('button', { name: 'Export as JSON' })).not.toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Export as JSON' }))
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    expect(save.mock.calls[0][0]).toBe('mcp-servers.json')
    expect(ArrayBuffer.isView(save.mock.calls[0][1])).toBe(true)
    expect(Object.prototype.toString.call(save.mock.calls[0][1])).toBe('[object Uint8Array]')
    expect(JSON.parse(new TextDecoder().decode(save.mock.calls[0][1] as Uint8Array))).toEqual({
      mcpServers: { 'User server': { name: 'User server', type: 'stdio', command: 'node' } }
    })
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('refuses duplicate names before Save and disables a second export while Save is pending', async () => {
    const user = userEvent.setup()
    const save = vi.spyOn(window.api.file, 'save')
    mocks.servers = [
      { id: 'a', name: 'same', isActive: false },
      { id: 'b', name: 'same', isActive: true }
    ]
    const view = render(<McpServersList />)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(screen.getByRole('button', { name: 'Export as JSON' }))
    expect(save).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Cannot export MCP servers with duplicate names: same')
    mocks.servers = [mocks.servers[0]]
    let resolve!: (path: string | null) => void
    save.mockReturnValue(
      new Promise((done) => {
        resolve = done
      })
    )
    view.rerender(<McpServersList />)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(screen.getByRole('button', { name: 'Export as JSON' }))
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('button', { name: 'Export as JSON' })).toBeDisabled()
    await act(async () => resolve(null))
    expect(screen.getByRole('button', { name: 'Export as JSON' })).not.toBeDisabled()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Export as JSON' })).not.toBeInTheDocument())
  })
})
