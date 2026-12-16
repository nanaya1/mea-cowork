// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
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
    await waitFor(() => expect(mocks.refetchMcpServers).toHaveBeenCalled())
    mocks.refetchMcpServers.mockClear()

    await user.click(screen.getByRole('button', { name: 'settings.mcp.install' }))

    await waitFor(() => expect(mocks.install).toHaveBeenCalledWith('weather'))
    expect(mocks.refetchMcpServers).toHaveBeenCalledOnce()
  })

  it('keeps a disabled connector installed without a try action', () => {
    mocks.servers = [{ id: 'local', name: 'Weather', isActive: false }]
    render(<OrgConnectorList />)
    expect(screen.queryByRole('button', { name: 'library.skill_detail.try' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'settings.skills.installed' })).toBeDisabled()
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
    const navigate = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('cherry:open-main-route', navigate, { once: true })
    render(<OrgConnectorList />)
    await userEvent.click(screen.getByRole('button', { name: 'library.skill_detail.try' }))
    expect((navigate.mock.calls[0][0] as CustomEvent).detail.path).toBe('/app/new-task?mode=agent&mcpServerId=local')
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

  it('launches the matching local server even if its display name changed', async () => {
    mocks.servers = [
      { id: 'wrong', name: 'Weather', isActive: false },
      { id: 'local', name: 'Renamed', reference: 'source-42', isActive: true }
    ]
    Object.assign(mocks.connectorsState.connectors[0], {
      resourceId: '42',
      sourceReference: 'source-42',
      installed: true
    })
    const navigate = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('cherry:open-main-route', navigate, { once: true })
    render(<OrgConnectorList />)
    await userEvent.click(screen.getByRole('button', { name: 'library.skill_detail.try' }))
    expect((navigate.mock.calls[0][0] as CustomEvent).detail.path).toBe('/app/new-task?mode=agent&mcpServerId=local')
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
