// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Use real tabs so inactive panels stay hidden during navigation.
vi.unmock('@cherrystudio/ui')

const { personalSession } = vi.hoisted(() => ({
  personalSession: { signedIn: false }
}))

const skillsCatalogMock = vi.hoisted(() => ({
  available: true,
  skills: [] as Array<{ slug: string }>,
  loading: false,
  error: null as string | null,
  install: vi.fn(),
  installing: new Set<string>(),
  refetch: vi.fn(),
  disabledSlugs: [] as string[],
  installedSlugs: new Set<string>(),
  remove: vi.fn()
}))
const { openRouteMock, resourceControllerOptions } = vi.hoisted(() => ({
  openRouteMock: vi.fn(),
  resourceControllerOptions: { onCreateSkillWithAgent: undefined as ((skill: { id: string }) => void) | undefined }
}))

type MockSkillController = {
  gridProps: {
    onOpenSkillMarketplace: () => void
    onOpenSystemSkills: () => void
    onCreate: (type: string) => void
  }
  dialogs: {
    skillMarketplaceOpen: boolean
    systemSkillOpen: boolean
    skillImportOpen: boolean
  }
}

vi.mock('@renderer/components/resourceCatalog/catalog', () => ({
  SkillHubCatalogView: ({ search }: { search: string }) => <div>SkillHub search: {search}</div>,
  OrgSkillCatalogView: ({ search }: { search: string }) => <div>org skills: {search}</div>,
  SkillCatalogDialogs: ({ controller }: { controller: MockSkillController }) => (
    <div>
      skill dialogs: {controller.dialogs.skillMarketplaceOpen ? 'marketplace' : ''}
      {controller.dialogs.systemSkillOpen ? 'system' : ''}
      {controller.dialogs.skillImportOpen ? 'import' : ''}
    </div>
  ),
  SkillCatalogHeaderActions: ({ controller }: { controller: MockSkillController }) => (
    <div>
      <button type="button" onClick={controller.gridProps.onOpenSkillMarketplace}>
        marketplace
      </button>
      <button type="button" onClick={controller.gridProps.onOpenSystemSkills}>
        system
      </button>
      <button type="button" onClick={() => controller.gridProps.onCreate('skill')}>
        import
      </button>
    </div>
  ),
  SkillCatalogView: ({ showDialogs }: { showDialogs?: boolean }) => (
    <div>installed skills: {showDialogs === false ? 'shared dialogs' : 'own dialogs'}</div>
  )
}))

vi.mock('@renderer/hooks/usePersonalAccountDetails', () => ({
  usePersonalAccountDetails: () => ({ data: personalSession.signedIn ? { username: 'cowork-test' } : null })
}))

const connectorsCatalogMock = vi.hoisted(() => ({
  available: false,
  connectors: [] as Array<{ slug: string }>,
  loading: false,
  error: null as string | null,
  install: vi.fn(),
  installing: new Set<string>(),
  refetch: vi.fn()
}))

vi.mock('@renderer/hooks/useOrgConnectors', async () => {
  const { createContext } = await import('react')
  const ConnectorCatalogContext = createContext<unknown>(null)
  return { useOrgConnectors: () => connectorsCatalogMock, ConnectorCatalogContext }
})

vi.mock('@renderer/hooks/useOrgSkills', () => ({
  useOrgSkills: () => skillsCatalogMock
}))

vi.mock('@renderer/services/mainWindowNavigation', () => ({
  openRoute: openRouteMock
}))

vi.mock('./EngineerCatalogPage', () => ({
  default: () => <div>engineer catalog</div>
}))

vi.mock('@renderer/hooks/resourceCatalog', () => ({
  useResourceCatalogController: (
    _type: string,
    options?: { onCreateSkillWithAgent?: (skill: { id: string }) => void }
  ) => {
    resourceControllerOptions.onCreateSkillWithAgent = options?.onCreateSkillWithAgent
    const [skillMarketplaceOpen, setSkillMarketplaceOpen] = useState(false)
    const [systemSkillOpen, setSystemSkillOpen] = useState(false)
    const [skillImportOpen, setSkillImportOpen] = useState(false)
    return {
      gridProps: {
        allResources: [{ type: 'skill' }, { type: 'skill' }, { type: 'assistant' }],
        onOpenSkillMarketplace: () => setSkillMarketplaceOpen(true),
        onOpenSystemSkills: () => setSystemSkillOpen(true),
        onCreate: () => setSkillImportOpen(true),
        onCreateSkillWithAgent: () => options?.onCreateSkillWithAgent?.({ id: 'builtin-skill-creator' })
      },
      dialogs: { skillMarketplaceOpen, systemSkillOpen, skillImportOpen }
    }
  }
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        'workspace.skillsConnectors.title': 'Skills & Extensions',
        'settings.skills.title': 'Skills',
        'workspace.resources.connectors': 'Connectors',
        'workspace.resources.engineers': 'Engineers',
        'workspace.resources.connectorsDescription': 'Manage existing connectors.',
        'workspace.skill_catalog.my_installed': 'My installed',
        'title.marketplace': 'Marketplace'
      })[key] ?? key
  })
}))

import SkillsConnectorsPage from './SkillsConnectorsPage'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  openRouteMock.mockClear()
  resourceControllerOptions.onCreateSkillWithAgent = undefined
  personalSession.signedIn = false
  skillsCatalogMock.available = true
})

describe('SkillsConnectorsPage', () => {
  it('opens a new task with the builtin skill-creator preselected', () => {
    render(<SkillsConnectorsPage connectorView={<div>connector catalog</div>} initialTab="skill" />)

    resourceControllerOptions.onCreateSkillWithAgent?.({ id: 'builtin-skill-creator' })

    expect(openRouteMock).toHaveBeenCalledExactlyOnceWith('/app/new-task', {
      mode: 'agent',
      skillId: 'builtin-skill-creator'
    })
  })

  it('keeps SkillHub and search available to signed-out users', async () => {
    render(<SkillsConnectorsPage connectorView={<div>connector catalog</div>} initialTab="skill" />)

    await userEvent.type(screen.getByPlaceholderText('workspace.resources.searchSkills'), '周报')
    expect(screen.getByText('SkillHub search: 周报')).toBeVisible()
    expect(screen.queryByRole('tab', { name: 'Marketplace' })).not.toBeInTheDocument()
  })

  it('defaults to Engineers and keeps installed skills in the third tab with primary navigation available', async () => {
    const user = userEvent.setup()
    personalSession.signedIn = true
    skillsCatalogMock.available = false
    render(<SkillsConnectorsPage connectorView={<div>connector catalog</div>} />)

    expect(screen.getByRole('tab', { name: 'Engineers', selected: true })).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'Skills' }))

    expect(screen.getAllByRole('tab')).toEqual([
      screen.getByRole('tab', { name: 'Engineers' }),
      screen.getByRole('tab', { name: 'Skills' }),
      screen.getByRole('tab', { name: 'Connectors' }),
      screen.getByRole('tab', { name: 'Marketplace', selected: true }),
      screen.getByRole('tab', { name: 'SkillHub' }),
      screen.getByRole('tab', { name: 'My installed' })
    ])
    await user.type(screen.getByPlaceholderText('workspace.resources.searchSkills'), '周报')
    expect(screen.getByText('org skills: 周报')).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'SkillHub' }))
    expect(screen.getByText('SkillHub search: 周报')).toBeVisible()
    const installed = screen.getByRole('tab', { name: 'My installed' })
    expect(installed).toHaveTextContent(/^My installed$/)
    await user.click(installed)
    expect(screen.getByText('installed skills: shared dialogs')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'marketplace' }))
    expect(screen.getByText(/skill dialogs: marketplace/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'system' }))
    expect(screen.getByText(/skill dialogs: marketplacesystem/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'import' }))
    expect(screen.getByText(/skill dialogs: marketplacesystemimport/)).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Connectors' }))
    expect(screen.getByText('connector catalog')).toBeVisible()

    await user.click(screen.getByRole('tab', { name: 'Engineers' }))
    expect(screen.getByText('engineer catalog')).toBeVisible()
  })

  it('updates the primary tab when navigation changes initialTab on the reused page', () => {
    const view = render(<SkillsConnectorsPage connectorView={<div>connector catalog</div>} initialTab="engineer" />)

    view.rerender(<SkillsConnectorsPage connectorView={<div>connector catalog</div>} initialTab="connector" />)

    expect(screen.getByRole('tab', { name: 'Connectors', selected: true })).toBeVisible()
    expect(screen.getByText('connector catalog')).toBeVisible()
  })
})
