// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type * as ReactModule from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as CherryUiModule from '@cherrystudio/ui'
import { OPEN_MAIN_ROUTE_EVENT, type OpenMainRouteEvent } from '@renderer/services/mainWindowNavigation'

const mocks = vi.hoisted(() => ({
  ipcRequest: vi.fn(),
  updateGlobalEnabled: vi.fn()
}))

vi.mock('@renderer/components/markdown', () => ({ AppMarkdown: ({ children }: { children: string }) => children }))

vi.mock('@renderer/ipc', () => ({
  ipcApi: { request: mocks.ipcRequest }
}))

vi.mock('@renderer/hooks/resourceCatalog', () => ({
  useSkillMutationsById: () => ({
    updateGlobalEnabled: mocks.updateGlobalEnabled,
    isUpdating: false
  })
}))

vi.mock('@renderer/components/resourceCatalog/dialogs/delete', () => ({
  ResourceDeleteConfirmDialog: () => null
}))

// [enterprise] 覆写 DropdownMenu 家族为可交互 fake（真实 Radix 内容仅在 open 时渲染，jsdom 点击不可靠）。
// 其余组件保留真实实现，避免影响既有断言。
vi.mock('@cherrystudio/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof CherryUiModule>()
  const React = await vi.importActual<typeof ReactModule>('react')
  const DropdownMenuContext = React.createContext<{ open: boolean; setOpen: (open: boolean) => void }>({
    open: false,
    setOpen: () => {}
  })

  return {
    ...actual,
    DropdownMenu: ({
      children,
      open,
      onOpenChange
    }: {
      children?: ReactNode
      open?: boolean
      onOpenChange?: (open: boolean) => void
    }) => {
      const [internalOpen, setInternalOpen] = React.useState(open ?? false)
      const actualOpen = open ?? internalOpen
      const setOpen = (nextOpen: boolean) => {
        if (open === undefined) setInternalOpen(nextOpen)
        onOpenChange?.(nextOpen)
      }
      return <DropdownMenuContext value={{ open: actualOpen, setOpen }}>{children}</DropdownMenuContext>
    },
    DropdownMenuContent: ({ children }: { children?: ReactNode }) => {
      const { open } = React.use(DropdownMenuContext)
      return open ? <div role="menu">{children}</div> : null
    },
    DropdownMenuItem: ({
      children,
      disabled,
      onSelect,
      ...props
    }: ComponentProps<'button'> & {
      disabled?: boolean
      onSelect?: (event: React.MouseEvent<HTMLButtonElement>) => void
    }) => (
      <button
        type="button"
        role="menuitem"
        disabled={disabled}
        aria-disabled={disabled || undefined}
        onClick={(event) => onSelect?.(event)}
        {...props}>
        {children}
      </button>
    ),
    DropdownMenuTrigger: ({ asChild, children }: { asChild?: boolean; children?: ReactNode }) => {
      const { open, setOpen } = React.use(DropdownMenuContext)
      if (asChild) return <span onClickCapture={() => setOpen(!open)}>{children}</span>
      return (
        <button type="button" onClick={() => setOpen(!open)}>
          {children}
        </button>
      )
    }
  }
})

vi.mock('../ResourceCatalogDialogs', () => ({
  ResourceCatalogDialogs: () => null
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        'common.all': 'All',
        'settings.skills.globalToggle': 'Enable skill globally',
        'settings.skills.installed': 'installed',
        'workspace.skillsConnectors.mySkills': 'My Skills',
        'workspace.skillsConnectors.sourceFilter': 'Filter skills by source',
        'workspace.skillsConnectors.sources.builtin': 'Built-in',
        'workspace.skillsConnectors.sources.custom': 'Custom (Upload)',
        'workspace.skillsConnectors.sources.marketplace': 'Marketplace (Online)',
        'workspace.skillsConnectors.sources.org': 'Organization',
        'workspace.skillsConnectors.sources.system': 'System',
        'library.skill_add.create_with_task': '通过任务创建',
        'library.skill_add.online_search': 'Online search',
        'library.skill_add.system_search': 'System search',
        'library.skill_add.local_import': 'Local import',
        'library.skill_add.org_skills': 'Organization skills'
      })[key] ?? key
  })
}))

import { getSkillInitial, getSkillSourceFilter, SkillCatalogView } from '../SkillCatalogView'

function skill(id: string, name: string, source: string, iconFileName?: string, sourceUrl?: string) {
  return {
    id,
    type: 'skill',
    name,
    description: `${name} description`,
    avatar: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    raw: { id, name, source, sourceUrl, iconFileName, version: '1.0.0', isGlobalEnabled: true }
  }
}

function controller() {
  const resources = [
    skill('builtin', 'Builtin skill', 'builtin', 'icon.png'),
    skill('marketplace', 'Marketplace skill', 'marketplace'),
    skill('local', 'Local skill', 'local'),
    skill('zip', 'ZIP skill', 'zip'),
    skill('system', 'System skill', 'system')
  ]

  return {
    resourceError: undefined,
    refetch: vi.fn(),
    gridProps: {
      resources,
      allResources: resources,
      search: '',
      isLoading: false,
      onSearchChange: vi.fn(),
      onOpenSkillMarketplace: vi.fn(),
      onOpenSystemSkills: vi.fn(),
      onCreateSkillWithAgent: vi.fn(),
      onCreate: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn()
    },
    dialogs: {
      deleteConfirm: null,
      setDeleteConfirm: vi.fn()
    }
  }
}

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.ipcRequest.mockResolvedValue({ builtin: 'file:///managed/icon.png' })
})

describe('SkillCatalogView helpers', () => {
  it.each([
    ['builtin', 'builtin'],
    ['marketplace', 'marketplace'],
    ['local', 'custom'],
    ['zip', 'custom'],
    ['system', 'custom'],
    ['unknown', null]
  ])('maps source %s to %s', (source, expected) => {
    expect(getSkillSourceFilter(source)).toBe(expected)
  })

  it('[enterprise] maps a copied organization skill to the organization source', () => {
    expect(getSkillSourceFilter('local', 'org-skill:review')).toBe('org')
  })

  it('uses the first visible uppercased character as the image fallback', () => {
    expect(getSkillInitial('  frontend-design')).toBe('F')
    expect(getSkillInitial('  中文技能')).toBe('中')
    expect(getSkillInitial('   ')).toBe('?')
  })
})

describe('SkillCatalogView', () => {
  it('starts skill creation from the add menu through a task', async () => {
    const user = userEvent.setup()
    const testController = controller()
    render(<SkillCatalogView controller={testController as never} />)

    await user.click(screen.getByRole('button', { name: /skill_add\.add/ }))
    await user.click(screen.getByRole('menuitem', { name: '通过任务创建' }))

    expect(testController.gridProps.onCreateSkillWithAgent).toHaveBeenCalledOnce()
  })

  it('shows source counts and filters local, ZIP, and system skills as custom uploads', async () => {
    const user = userEvent.setup()
    render(<SkillCatalogView controller={controller() as never} />)

    expect(screen.getByRole('tab', { name: 'All 5' })).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Built-in 1' })).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Marketplace (Online) 1' })).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Custom (Upload) 3' })).toBeVisible()

    const sourceTabs = screen.getByRole('tablist', { name: 'Filter skills by source' })
    const toolbar = sourceTabs.parentElement
    expect(toolbar).not.toBeNull()
    expect(within(toolbar!).getByPlaceholderText('workspace.resources.searchSkills')).toBeVisible()
    expect(within(toolbar!).getByRole('button', { name: /skill_add\.add/ })).toBeVisible()

    await user.click(screen.getByRole('tab', { name: 'Custom (Upload) 3' }))

    expect(screen.getByLabelText('Local skill')).toBeVisible()
    expect(screen.getByLabelText('ZIP skill')).toBeVisible()
    expect(screen.getByLabelText('System skill')).toBeVisible()
    expect(screen.queryByLabelText('Builtin skill')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Marketplace skill')).not.toBeInTheDocument()
  })

  it.each([
    ['cowork-resource:skill:server:42', '42'],
    ['org-skill:report', undefined]
  ])('shows Picks metadata for %s', async (sourceUrl, resourceId) => {
    const data = controller()
    data.gridProps.resources = [skill('copy', 'Local', 'local', undefined, sourceUrl)]
    const catalog = {
      skills: [
        {
          resourceId,
          slug: 'report',
          name: 'Report',
          description: 'Catalog text',
          version: '3.0',
          installedVersion: resourceId ? '1.0.1' : undefined,
          contentHash: '',
          downloadUrl: '',
          categories: [{ code: 'work', name: 'Work' }],
          tags: [{ code: 'pdf', name: 'PDF' }]
        }
      ],
      installedSlugs: new Set([resourceId ?? 'report'])
    }
    render(<SkillCatalogView controller={data as never} secondary showDialogs={false} catalog={catalog} />)
    await userEvent.click(screen.getByRole('listitem', { name: 'Local' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Report' }))
    expect(dialog.queryByText('v3.0')).not.toBeInTheDocument()
    for (const value of ['Catalog text', resourceId ? 'v1.0.1' : 'v1.0.0', 'Work', 'PDF'])
      expect(dialog.getByText(value)).toBeVisible()
    expect(mocks.ipcRequest).not.toHaveBeenCalled()
  })

  it('loads the matching SkillHub overview and metadata for an installed package', async () => {
    const user = userEvent.setup()
    const data = controller()
    data.gridProps.resources = [skill('local-id', 'Mission', 'marketplace', undefined, 'skillhub:mission@2.0')]
    mocks.ipcRequest.mockResolvedValueOnce({
      id: 'mission',
      name: 'Mission',
      version: '2.0',
      author: 'Team',
      industry: 'Space',
      domain: 'Design',
      dependencies: ['orbit'],
      guide: 'Mission guide'
    })
    render(<SkillCatalogView controller={data as never} secondary showDialogs={false} />)
    await user.click(screen.getByRole('listitem', { name: 'Mission' }))
    expect(mocks.ipcRequest).toHaveBeenCalledWith('skill.skillhub.detail', { id: 'mission' })
    const dialog = within(screen.getByRole('dialog'))
    expect(await dialog.findByText('Mission guide')).toBeVisible()
    for (const value of ['v2.0', 'Team', 'Space', 'Design', 'orbit']) expect(dialog.getByText(value)).toBeVisible()
  })

  it('keeps the installed version offline and ignores a newer guide after retry', async () => {
    const user = userEvent.setup()
    const data = controller()
    data.gridProps.resources = [skill('local-id', 'Local', 'marketplace', undefined, 'skillhub:legacy@1.2%2Bbuild')]
    mocks.ipcRequest.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      id: 'legacy',
      name: 'New',
      version: '2.0',
      guide: 'New guide',
      dependencies: []
    })
    render(<SkillCatalogView controller={data as never} secondary showDialogs={false} />)
    await user.click(screen.getByRole('listitem', { name: 'Local' }))
    const dialog = within(screen.getByRole('dialog'))
    const retry = await dialog.findByRole('button', { name: 'common.retry' })
    expect(dialog.getByText('v1.2+build')).toBeVisible()
    await user.click(retry)
    await waitFor(() => expect(retry).not.toBeInTheDocument())
    expect(dialog.getByText('v1.2+build')).toBeVisible()
    expect(dialog.queryByText('New guide')).not.toBeInTheDocument()
  })

  it('opens installed skill details even when the page hosts the management dialogs', async () => {
    const user = userEvent.setup()
    render(<SkillCatalogView controller={controller() as never} secondary showDialogs={false} />)

    const card = screen.getByRole('listitem', { name: 'Local skill' })
    await user.click(card)
    const dialog = screen.getByRole('dialog', { name: 'Local skill' })
    expect(within(dialog).getByText('v1.0.0')).toBeVisible()
    expect(within(dialog).getByRole('button', { name: 'workspace.skill_catalog.installed' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps system skill tags without a dedicated filter in My installed', () => {
    render(<SkillCatalogView controller={controller() as never} secondary />)

    expect(screen.queryByRole('tab', { name: 'System' })).not.toBeInTheDocument()
    const systemSkill = screen.getByRole('listitem', { name: 'System skill' })
    expect(systemSkill).toBeVisible()
    expect(within(systemSkill).getByText('System')).toBeVisible()
    expect(screen.getByRole('listitem', { name: 'Local skill' })).toBeVisible()
  })

  it('[enterprise] shows an organization tag for a copied organization skill', () => {
    const testController = controller()
    const orgSkill = skill('org-copy', 'Organization skill', 'local', undefined, 'org-skill:review')
    testController.gridProps.resources = [orgSkill]
    testController.gridProps.allResources = [orgSkill]

    render(<SkillCatalogView controller={testController as never} />)

    expect(within(screen.getByLabelText('Organization skill')).getByText('Organization')).toBeVisible()
  })

  it('filters installed skills by global enablement and built-in source', async () => {
    const user = userEvent.setup()
    const testController = controller()
    testController.gridProps.resources[0].raw.isGlobalEnabled = false
    render(<SkillCatalogView controller={testController as never} secondary />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'All',
      'common.enabled',
      'library.config.tools.inactive_badge',
      'Built-in'
    ])
    await user.click(tabs[1])
    expect(screen.queryByText('Builtin skill')).not.toBeInTheDocument()
    expect(screen.getByText('Local skill')).toBeVisible()
    for (const tab of [tabs[2], tabs[3]]) {
      await user.click(tab)
      expect(screen.getByText('Builtin skill')).toBeVisible()
      expect(screen.queryByText('Local skill')).not.toBeInTheDocument()
    }
    await user.click(tabs[0])
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
  })

  it('hides the try action when a skill is globally disabled', () => {
    const testController = controller()
    for (const resource of testController.gridProps.resources) resource.raw.isGlobalEnabled = false
    render(<SkillCatalogView controller={testController as never} secondary />)
    expect(screen.queryByRole('button', { name: 'library.skill_detail.try' })).not.toBeInTheDocument()
  })

  it('starts a task with the selected installed skill without opening its details', async () => {
    const user = userEvent.setup()
    const testController = controller()
    render(<SkillCatalogView controller={testController as never} secondary />)
    const card = within(screen.getByRole('listitem', { name: 'Local skill' }))
    let path = ''
    const onRoute = (event: Event) => {
      event.preventDefault()
      path = (event as OpenMainRouteEvent).detail.path
    }
    window.addEventListener(OPEN_MAIN_ROUTE_EVENT, onRoute)
    try {
      await user.click(card.getByRole('button', { name: 'library.skill_detail.try' }))
      expect(path).toBe('/app/new-task?mode=agent&skillId=local')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    } finally {
      window.removeEventListener(OPEN_MAIN_ROUTE_EVENT, onRoute)
    }
  })

  it('toggles a skill globally without opening its details', async () => {
    const user = userEvent.setup()
    const testController = controller()
    mocks.updateGlobalEnabled.mockResolvedValueOnce({})
    render(<SkillCatalogView controller={testController as never} />)

    await waitFor(() => expect(mocks.ipcRequest).toHaveBeenCalled())
    const toggles = screen.getAllByRole('switch', { name: 'Enable skill globally' })
    await user.click(toggles[0])

    expect(mocks.updateGlobalEnabled).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('resolves only skills carrying icon metadata', async () => {
    render(<SkillCatalogView controller={controller() as never} />)

    await waitFor(() => {
      expect(mocks.ipcRequest).toHaveBeenCalledWith('skill.icons.resolve', { skillIds: ['builtin'] })
    })
  })

  it('shows a card image on a transparent background and colors the fallback after an image error', async () => {
    render(<SkillCatalogView controller={controller() as never} />)

    const card = screen.getByRole('listitem', { name: 'Builtin skill' })
    const icon = await waitFor(() => {
      const image = card.querySelector('img')
      expect(image).toHaveAttribute('src', 'file:///managed/icon.png')
      return image!
    })
    const avatar = icon.parentElement!
    const transparent = 'rgba(0, 0, 0, 0)'
    expect(getComputedStyle(avatar).backgroundColor).toBe(transparent)

    fireEvent.error(icon)

    expect(avatar).toHaveTextContent('B')
    expect(avatar.querySelector('img')).not.toBeInTheDocument()
    expect(getComputedStyle(avatar).backgroundColor).not.toBe(transparent)
  })

  it('[enterprise] no longer shows the org skills button even when the handler exists', async () => {
    const testController = controller()
    ;(testController.gridProps as Record<string, unknown>).onOpenOrgSkills = vi.fn()
    render(<SkillCatalogView controller={testController as never} />)

    expect(screen.queryByRole('button', { name: 'Organization skills' })).not.toBeInTheDocument()
  })

  it('[enterprise] keeps the org item out of the add dropdown when the handler exists', async () => {
    const user = userEvent.setup()
    const testController = controller()
    ;(testController.gridProps as Record<string, unknown>).onOpenOrgSkills = vi.fn()
    render(<SkillCatalogView controller={testController as never} />)

    await user.click(screen.getByRole('button', { name: /skill_add\.add/ }))

    const menu = screen.getByRole('menu')
    const items = within(menu).getAllByRole('menuitem')
    expect(items.some((item) => /Organization skills/.test(item.textContent ?? ''))).toBe(false)
    expect(within(menu).queryByRole('menuitem', { name: 'Online search' })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'System search' })).not.toBeInTheDocument()
  })
})
