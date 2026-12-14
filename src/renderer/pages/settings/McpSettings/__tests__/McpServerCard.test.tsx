import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'
import type { McpServer } from '@shared/data/types/mcpServer'

import McpServerCard from '../McpServerCard'

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn(),
  request: vi.fn()
}))

vi.mock('@renderer/ipc', () => ({
  ipcApi: { request: mocks.request }
}))

vi.mock('@renderer/data/hooks/useDataApi', async (importOriginal) => {
  const actual = await importOriginal<object>()
  return { ...actual, useInvalidateCache: () => mocks.invalidate }
})

vi.mock('@renderer/hooks/useMcpRuntimeStatus', () => ({
  useMcpRuntimeStatus: () => ({ state: 'disabled', lastError: undefined })
}))

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<object>()
  return {
    ...actual,
    useTranslation: () => ({ t: (key: string) => key })
  }
})

describe('McpServerCard', () => {
  it('reads an active server version without asking the runtime to connect', async () => {
    mocks.request.mockReset().mockResolvedValue('1.2.3')
    const server: McpServer = { id: 'oauth-server', name: 'OAuth', type: 'streamableHttp', isActive: true }

    render(<McpServerCard server={server} onEdit={vi.fn()} />)

    expect(await screen.findByText('1.2.3')).toBeInTheDocument()
    expect(mocks.request).toHaveBeenCalledWith('mcp.server.get_version', { serverId: 'oauth-server', connect: false })
  })

  it('hides the try action for an inactive connector', () => {
    render(
      <McpServerCard
        server={{ id: 'inactive', name: 'Weather', type: 'sse', isActive: false }}
        onEdit={vi.fn()}
        variant="catalog"
      />
    )
    expect(screen.queryByRole('button', { name: 'library.skill_detail.try' })).not.toBeInTheDocument()
  })

  it('launches an active connector without editing it', async () => {
    mocks.request.mockResolvedValue(undefined)
    const server: McpServer = { id: 'local-1', name: 'Weather', type: 'sse', isActive: true }
    const onEdit = vi.fn()
    const navigate = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('cherry:open-main-route', navigate, { once: true })
    render(<McpServerCard server={server} onEdit={onEdit} variant="catalog" />)

    const button = screen.getByRole('button', { name: 'library.skill_detail.try' })
    expect(button).toBeVisible()
    await userEvent.click(button)
    expect((navigate.mock.calls[0][0] as CustomEvent).detail.path).toBe('/app/new-task?mode=agent&mcpServerId=local-1')
    expect(onEdit).not.toHaveBeenCalled()
    await userEvent.click(screen.getByText('Weather'))
    expect(onEdit).toHaveBeenCalledOnce()
  })

  it('does not expose a sidebar shortcut action', () => {
    const server: McpServer = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Filesystem',
      type: 'stdio',
      command: 'npx',
      isActive: false
    }

    render(<McpServerCard server={server} onEdit={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'launchpad.pin_to_sidebar' })).not.toBeInTheDocument()
  })

  it('omits organization and version tags in the installed catalog', () => {
    mocks.request.mockReset().mockResolvedValue('1.2.3')
    const server: McpServer = {
      id: 'server-1',
      name: 'Organization connector',
      type: 'sse',
      baseUrl: 'https://enterprise.example/sse',
      isActive: true,
      installSource: 'manual',
      tags: ['org']
    }

    render(<McpServerCard server={server} onEdit={vi.fn()} variant="catalog" />)

    expect(screen.queryByText('workspace.skillsConnectors.sources.org')).not.toBeInTheDocument()
    expect(screen.queryByText('workspace.skillsConnectors.sources.builtin')).not.toBeInTheDocument()
    expect(mocks.request).not.toHaveBeenCalledWith('mcp.server.get_version', expect.anything())
  })

  it('shows the built-in tag alongside the provider for a built-in connector', () => {
    const server: McpServer = {
      id: 'builtin-1',
      name: 'Calendar',
      type: 'stdio',
      isActive: false,
      installSource: 'builtin',
      provider: 'Example'
    }
    render(<McpServerCard server={server} onEdit={vi.fn()} variant="catalog" />)
    const visibleTag = { selector: 'div:not([aria-hidden]) > span' }
    expect(screen.getByText('workspace.skillsConnectors.sources.builtin', visibleTag)).toBeVisible()
    expect(screen.getByText('Example', visibleTag)).toBeVisible()
    expect(screen.queryByText('settings.mcp.builtinServers')).not.toBeInTheDocument()
  })

  it('deletes a server whose card crashed through the mcp.server.remove IPC channel', async () => {
    mocks.request.mockResolvedValue(undefined)
    mocks.invalidate.mockResolvedValue(undefined)
    // Silence React's console noise for the deliberately crashed card body.
    vi.spyOn(console, 'error').mockImplementation(() => {})

    // A corrupt row (non-string name) crashes the card body; the error fallback
    // is the card's only delete entry point for such a broken server.
    const brokenServer: McpServer = {
      id: 'server-1',
      name: { corrupt: true } as unknown as string,
      type: 'stdio',
      command: 'broken',
      isActive: false
    }

    const user = userEvent.setup()
    render(<McpServerCard server={brokenServer} onEdit={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: /common\.delete/ }))

    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(popup.confirm).toHaveBeenCalled()
    expect(mocks.request).toHaveBeenCalledWith('mcp.server.remove', { serverId: 'server-1' })
    expect(mocks.invalidate).toHaveBeenCalledWith('/mcp-servers')
    expect(toast.error).not.toHaveBeenCalled()
  })
})
