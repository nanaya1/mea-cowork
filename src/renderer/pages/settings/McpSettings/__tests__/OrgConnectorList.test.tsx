// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.unmock('@cherrystudio/ui')
const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  request: vi.fn(),
  unsubscribe: vi.fn(),
  confirm: vi.fn(),
  status: { state: 'connected' } as { state: string; lastError?: string; authorizing?: boolean },
  servers: [] as { id: string; name: string; reference?: string; isActive: boolean }[],
  install: vi.fn(),
  refetchMcpServers: vi.fn(),
  connectorsState: {
    connectors: [
      {
        slug: 'weather',
        name: 'Weather',
        description: 'Weather connector',
        type: 'sse' as const,
        baseUrl: 'https://enterprise.example/sse',
        config: {}
      }
    ],
    loading: false,
    error: null as string | null,
    installing: new Set<string>(),
    refetch: vi.fn()
  }
}))

vi.mock('@renderer/hooks/useMcpRuntimeStatus', () => ({ useMcpRuntimeStatusMap: () => ({ local: mocks.status }) }))
vi.mock('@renderer/services/popup', () => ({ popup: { confirm: mocks.confirm } }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request, on: () => mocks.unsubscribe } }))
vi.mock('@data/hooks/useDataApi', () => ({ useMutation: () => ({ trigger: mocks.update }) }))
vi.mock('@renderer/hooks/useOrgConnectors', () => ({
  useOrgConnectors: () => ({
    connectors: mocks.connectorsState.connectors,
    loading: mocks.connectorsState.loading,
    error: mocks.connectorsState.error,
    install: mocks.install,
    installing: mocks.connectorsState.installing,
    refetch: mocks.connectorsState.refetch
  })
}))

vi.mock('@renderer/hooks/useMcpServer', () => ({
  useMcpServers: () => ({
    mcpServers: mocks.servers,
    refetch: mocks.refetchMcpServers
  })
}))

vi.mock('@renderer/components/CollapsibleSearchBar', () => ({
  default: () => null
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

import OrgConnectorList from '../OrgConnectorList'

describe('OrgConnectorList', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.status = { state: 'connected' }
    mocks.servers = []
    mocks.install.mockResolvedValue(undefined)
    mocks.refetchMcpServers.mockResolvedValue(undefined)
    mocks.connectorsState.connectors = [
      {
        slug: 'weather',
        name: 'Weather',
        description: 'Weather connector',
        type: 'sse',
        baseUrl: 'https://enterprise.example/sse',
        config: {}
      }
    ]
    mocks.connectorsState.loading = false
    mocks.connectorsState.error = null
  })

  it('refreshes My MCP after installing an organization connector', async () => {
    const user = userEvent.setup()
    render(<OrgConnectorList />)
    // 目录加载不再触发多余的 /mcp-servers 重拉（去掉了 mount 时的目录联动 refetch）
    expect(mocks.refetchMcpServers).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'settings.mcp.connector.connect' }))

    await waitFor(() => expect(mocks.install).toHaveBeenCalledWith('weather'))
    expect(mocks.refetchMcpServers).toHaveBeenCalledOnce()
  })

  it('keeps a disabled connector installed without a try action', () => {
    mocks.servers = [{ id: 'local', name: 'Weather', reference: 'source', isActive: false }]
    Object.assign(mocks.connectorsState.connectors[0], { sourceReference: 'source' })
    render(<OrgConnectorList />)
    expect(screen.queryByRole('button', { name: 'library.skill_detail.try' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'settings.mcp.connector.connect' })).toBeEnabled()
  })

  it('shows shared details and activates a new connector without exposing its endpoint', async () => {
    const user = userEvent.setup()
    Object.assign(mocks.connectorsState.connectors[0], { resourceId: '42', sourceReference: 'source' })
    render(<OrgConnectorList />)
    expect(screen.queryByTitle('settings.mcp.types.sse')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Weather' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('workspace.skill_catalog.basic_info')).toBeVisible()
    expect(dialog.getByText('settings.mcp.types.sse')).toBeVisible()
    expect(dialog.getByText('settings.mcp.connector.disconnected')).toBeVisible()
    expect(dialog.queryByText(/enterprise.example/)).toBeNull()
    expect(mocks.install).not.toHaveBeenCalled()
    mocks.refetchMcpServers.mockResolvedValueOnce({
      items: [{ id: 'local', name: 'Weather', reference: 'source', isActive: false }]
    })
    await user.click(dialog.getByRole('button', { name: 'settings.mcp.connector.connect' }))
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith('mcp.server.refresh_tools', { serverId: 'local' }))
    expect(mocks.install).toHaveBeenCalledWith('42')
    expect(mocks.update).toHaveBeenCalledWith({ params: { id: 'local' }, body: { isActive: true } })
  })

  it('stops a pending connection without removing it and allows reconnecting', async () => {
    const user = userEvent.setup()
    mocks.servers = [{ id: 'local', name: 'Weather', reference: 'source', isActive: false }]
    Object.assign(mocks.connectorsState.connectors[0], { sourceReference: 'source' })
    const pending = Promise.withResolvers<void>()
    mocks.request.mockReturnValueOnce(pending.promise)
    render(<OrgConnectorList />)
    await user.click(screen.getByRole('button', { name: 'Weather' }))
    const dialog = within(screen.getByRole('dialog'))
    const connect = () => dialog.getByRole('button', { name: 'settings.mcp.connector.connect' })
    await user.click(connect())
    await user.click(dialog.getByRole('button', { name: 'common.cancel' }))
    expect(mocks.update).toHaveBeenLastCalledWith({ params: { id: 'local' }, body: { isActive: false } })
    expect(mocks.request).toHaveBeenLastCalledWith('mcp.server.stop', { serverId: 'local' })
    pending.reject(new Error('stopped'))
    await user.click(connect())
    expect(mocks.request).toHaveBeenLastCalledWith('mcp.server.refresh_tools', { serverId: 'local' })
  })

  it('allows cancelling an already connecting server from its details', async () => {
    const user = userEvent.setup()
    mocks.servers = [{ id: 'local', name: 'Weather', reference: 'source', isActive: true }]
    Object.assign(mocks.connectorsState.connectors[0], { sourceReference: 'source' })
    mocks.status = { state: 'connecting' }
    render(<OrgConnectorList />)
    await user.click(screen.getByRole('button', { name: 'Weather' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'common.cancel' }))
    expect(mocks.update).toHaveBeenCalledWith({ params: { id: 'local' }, body: { isActive: false } })
    expect(mocks.request).toHaveBeenCalledWith('mcp.server.stop', { serverId: 'local' })
  })

  it('shares runtime status, cancels authorization and confirms removal of the exact source', async () => {
    const user = userEvent.setup()
    mocks.servers = [{ id: 'local', name: 'Renamed', reference: 'source', isActive: true }]
    Object.assign(mocks.connectorsState.connectors[0], { sourceReference: 'source' })
    mocks.status = { state: 'connecting', authorizing: true }
    const view = render(<OrgConnectorList filter="connected" />)
    expect(screen.queryByText('settings.mcp.connector.authorizationRequired')).not.toBeInTheDocument()
    view.rerender(<OrgConnectorList filter="disconnected" />)
    expect(screen.getByText('settings.mcp.connector.authorizationRequired')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'settings.mcp.runtimeStatus.authorizing' }))
    const dialog = within(screen.getByRole('dialog'))
    await user.click(dialog.getByRole('button', { name: 'common.cancel' }))
    expect(mocks.request).toHaveBeenCalledWith('mcp.server.cancel_authorization', { serverId: 'local' })
    mocks.status = { state: 'connected' }
    view.rerender(<OrgConnectorList />)
    expect(screen.queryByText('settings.mcp.connector.authorizationRequired')).not.toBeInTheDocument()
    const disconnect = dialog.getByRole('button', { name: 'settings.mcp.connector.disconnect' })
    mocks.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await user.click(disconnect)
    expect(mocks.request).toHaveBeenCalledTimes(1)
    await user.click(disconnect)
    expect(mocks.request).toHaveBeenCalledWith('mcp.server.remove', { serverId: 'local' })
  })

  it('keeps details open through a filter change in membership and offers retry on failure', async () => {
    const user = userEvent.setup()
    mocks.servers = [{ id: 'local', name: 'Weather', reference: 'source', isActive: true }]
    Object.assign(mocks.connectorsState.connectors[0], { sourceReference: 'source' })
    mocks.status = { state: 'error', lastError: 'Dynamic Client Registration rejected (HTTP 429)' }
    mocks.request.mockResolvedValueOnce([{ timestamp: 1, level: 'error', message: 'Registration rejected' }])
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const view = render(<OrgConnectorList filter="disconnected" />)
    await user.click(screen.getByRole('button', { name: 'Weather' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', { name: 'common.retry' })).toBeEnabled()
    expect(dialog.getByRole('button', { name: 'settings.mcp.connector.disconnect' })).toBeEnabled()
    expect(dialog.getByText('settings.mcp.connector.registrationLimited')).toBeVisible()
    expect(mocks.request).not.toHaveBeenCalledWith('mcp.server.get_logs', expect.anything())
    await user.click(dialog.getByText('settings.mcp.connector.viewLogs'))
    expect(await dialog.findByText('Registration rejected')).toBeVisible()
    expect(mocks.request).toHaveBeenCalledWith('mcp.server.get_logs', { serverId: 'local' })
    await user.click(dialog.getByRole('button', { name: 'settings.mcp.copyLogs' }))
    expect(copy).toHaveBeenCalledWith(expect.stringContaining('Registration rejected'))
    await user.click(dialog.getByText('settings.mcp.connector.collapseLogs'))
    expect(mocks.unsubscribe).toHaveBeenCalledOnce()
    expect(dialog.queryByText('Registration rejected')).toBeNull()
    mocks.status = { state: 'connected' }
    view.rerender(<OrgConnectorList filter="disconnected" />)
    expect(dialog.queryByText('settings.mcp.connector.failureReason')).toBeNull()
    expect(dialog.getByText('settings.mcp.runtimeStatus.connected')).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Weather' })).not.toBeInTheDocument())
  })

  it('centers an empty catalog state in the full panel', () => {
    mocks.connectorsState.connectors = []
    render(<OrgConnectorList />)

    const title = screen.getByText('library.org_skill.empty_title')
    expect(title.parentElement).toHaveClass('flex-1')
    expect(title.parentElement?.parentElement).toHaveClass('h-full', 'flex-col')
  })

  it('finds an enabled personal connector when the catalog only supplies its installed resource ID', async () => {
    mocks.servers = [
      { id: 'wrong', name: 'Weather', reference: `cowork-resource:mcp:${'a'.repeat(64)}:142`, isActive: true },
      { id: 'local', name: 'Renamed', reference: `cowork-resource:mcp:${'a'.repeat(64)}:42`, isActive: true }
    ]
    Object.assign(mocks.connectorsState.connectors[0], { resourceId: '42', installed: true })
    render(<OrgConnectorList />)
    expect(screen.getByRole('button', { name: 'settings.mcp.runtimeStatus.connected' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'settings.mcp.connector.connect' })).not.toBeInTheDocument()
  })

  it('does not guess when two services share a resource ID and no source is supplied', () => {
    mocks.servers = ['a', 'b'].map((id) => ({
      id,
      name: 'Weather',
      reference: `cowork-resource:mcp:${id.repeat(64)}:42`,
      isActive: true
    }))
    Object.assign(mocks.connectorsState.connectors[0], { resourceId: '42', installed: true })
    render(<OrgConnectorList />)
    expect(screen.queryByRole('button', { name: 'library.skill_detail.try' })).not.toBeInTheDocument()
  })

  it('marks the matching local server installed even if its display name changed', async () => {
    mocks.servers = [
      { id: 'wrong', name: 'Weather', isActive: false },
      { id: 'local', name: 'Renamed', reference: 'source-42', isActive: true }
    ]
    Object.assign(mocks.connectorsState.connectors[0], {
      resourceId: '42',
      sourceReference: 'source-42',
      installed: true
    })
    render(<OrgConnectorList />)
    expect(screen.getByRole('button', { name: 'settings.mcp.runtimeStatus.connected' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'settings.mcp.connector.connect' })).not.toBeInTheDocument()
    expect(mocks.install).not.toHaveBeenCalled()
  })

  // [enterprise] 刷新失败（已成功加载过）保留旧卡片，错误以非阻塞提示呈现，不整屏覆盖
  it('keeps the previous connector cards with a non-blocking notice when a refresh fails after a successful load', () => {
    mocks.connectorsState.connectors = [
      {
        slug: 'weather',
        name: 'Weather',
        description: 'Weather connector',
        type: 'sse',
        baseUrl: 'https://enterprise.example/sse',
        config: {}
      }
    ]
    mocks.connectorsState.error = '企业服务请求失败 (500)'

    render(<OrgConnectorList />)

    // 旧卡片仍可见（未被整屏错误替换）
    expect(screen.getByText('Weather')).toBeVisible()
    // 非阻塞错误提示（role=alert）
    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('企业服务请求失败 (500)')).toBeVisible()
  })
})
