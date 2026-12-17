// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Use real tabs so inactive panels stay hidden during navigation.
vi.unmock('@cherrystudio/ui')

const { personalSession } = vi.hoisted(() => ({
  personalSession: { signedIn: false }
}))

const connectorsCatalogMock = vi.hoisted(() => ({
  available: true,
  connectors: [] as Array<{ slug: string }>,
  loading: false,
  error: null as string | null,
  install: vi.fn(),
  installing: new Set<string>(),
  refetch: vi.fn()
}))

vi.mock('@renderer/hooks/usePersonalAccountDetails', () => ({
  usePersonalAccountDetails: () => ({ data: personalSession.signedIn ? { username: 'cowork-test' } : null })
}))

vi.mock('@renderer/hooks/useOrgConnectors', () => ({
  useOrgConnectors: () => connectorsCatalogMock
}))

vi.mock('@renderer/hooks/useMcpServer', () => ({
  useMcpServers: () => ({ mcpServers: [{ id: 'installed-server' }] })
}))

vi.mock('../OrgConnectorList', () => ({
  default: ({ variant }: { variant: string }) => <div>organization {variant}</div>
}))

vi.mock('../McpServersList', () => ({
  default: ({ variant, showTitle }: { variant: string; showTitle: boolean }) => (
    <div>
      installed {variant} {String(showTitle)}
    </div>
  )
}))

vi.mock('@renderer/pages/marketplace/MarketplaceMcpProvider', () => ({
  default: ({
    provider,
    existingServers,
    onBack
  }: {
    provider: { key: string }
    existingServers: unknown[]
    onBack: () => void
  }) => (
    <div>
      provider detail {provider.key} {existingServers.length}
      <button type="button" onClick={onBack}>
        Back
      </button>
    </div>
  )
}))

vi.mock('@renderer/pages/marketplace/providers/config', () => ({
  providers: [
    { key: 'bailian', nameKey: 'Bailian' },
    { key: 'modelscope', nameKey: 'ModelScope' }
  ],
  getProviderDisplayName: (provider: { nameKey: string }) => provider.nameKey,
  getMcpProviderLogo: () => undefined
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        'common.close': 'Close',
        'settings.mcp.registryOptions.custom': 'Custom',
        'marketplace.curated': 'Picks'
      })[key] ?? key
  })
}))

import McpCatalog from '../McpCatalog'

afterEach(() => {
  cleanup()
  personalSession.signedIn = false
  connectorsCatalogMock.available = true
})

describe('McpCatalog', () => {
  it('shows only installed connectors when signed out', () => {
    render(<McpCatalog />)
    expect(screen.getAllByRole('tab')).toEqual([screen.getByRole('tab', { name: 'Custom', selected: true })])
    expect(screen.getByText('installed catalog false')).toBeVisible()
  })

  it('defaults to Picks with Custom as the only other tab', async () => {
    personalSession.signedIn = true
    connectorsCatalogMock.available = false
    render(<McpCatalog />)
    const mine = screen.getByRole('tab', { name: 'Custom' })
    expect(screen.getAllByRole('tab')).toEqual([screen.getByRole('tab', { name: 'Picks', selected: true }), mine])
    expect(screen.getByText('organization catalog')).toBeVisible()
    expect(screen.queryByRole('combobox', { name: 'settings.mcp.connector.status' })).not.toBeInTheDocument()
    await userEvent.click(mine)
    expect(screen.getByText('installed catalog false')).toBeVisible()
  })

  it('keeps provider settings accessible from direct links', async () => {
    const user = userEvent.setup()
    render(<McpCatalog initialProvider="bailian" />)
    expect(screen.getByText('provider detail bailian 1')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    expect(screen.getByText('installed catalog false')).toBeVisible()
  })
})
