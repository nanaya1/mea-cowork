import { render, screen, waitFor } from '@testing-library/react'
import type * as LucideReact from 'lucide-react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ComposerPanelSymbol } from '@renderer/components/composer/quickPanel'
import type { ToolLauncherApi } from '@renderer/components/composer/tools/types'
import type { KnowledgeBase } from '@shared/data/types/knowledge'

import { KnowledgeBaseToolRuntime } from '../KnowledgeBaseButton'

const mocks = vi.hoisted(() => ({
  knowledgeBases: [] as KnowledgeBase[],
  orgCatalog: {
    public: [] as { id: string; name: string; description: null; documentCount?: number }[],
    shared: [] as { id: string; name: string; description: null; documentCount?: number }[],
    owned: []
  },
  language: 'en',
  knowledgeQueryOptions: vi.fn(),
  translationSuffix: '',
  openRoute: vi.fn(),
  quickPanel: {
    isVisible: false,
    symbol: '',
    updateList: vi.fn()
  }
}))

vi.mock('@renderer/components/QuickPanel', () => ({
  useQuickPanel: () => mocks.quickPanel
}))

vi.mock('@renderer/hooks/useKnowledgeBase', () => ({
  useKnowledgeBases: (options?: { enabled?: boolean }) => {
    mocks.knowledgeQueryOptions(options)
    return { bases: mocks.knowledgeBases, isLoading: false }
  }
}))

vi.mock('@renderer/hooks/useOrgKnowledge', () => ({
  useOrgKnowledge: () => ({ catalog: mocks.orgCatalog, loading: false })
}))

vi.mock('@renderer/services/mainWindowNavigation', () => ({
  openRoute: mocks.openRoute
}))

vi.mock('lucide-react', async (importOriginal) => ({
  ...(await importOriginal<typeof LucideReact>()),
  BookOpen: () => <span data-testid="book-open-icon" />
}))

vi.mock('react-i18next', () => ({
  initReactI18next: {
    init: vi.fn(),
    type: '3rdParty'
  },
  useTranslation: () => ({
    i18n: {
      language: mocks.language,
      resolvedLanguage: mocks.language
    },
    t: (key: string, options?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        'knowledge.org.local': '本地',
        'knowledge.org.public': '公共',
        'knowledge.org.share': '分享',
        'chat.input.knowledge_base': 'Knowledge Base',
        'chat.save.knowledge.empty.no_knowledge_base': 'No knowledge base',
        'common.selectedItems': `${options?.count ?? 0} selected`,
        'library.config.knowledge.doc_count': `${options?.count ?? 0} docs${mocks.translationSuffix}`
      }

      return translations[key] ?? key
    }
  })
}))

const createKnowledgeBase = (
  overrides: Partial<KnowledgeBase> & Pick<KnowledgeBase, 'id' | 'name'> & { itemCount?: number }
): KnowledgeBase =>
  ({
    itemCount: 0,
    ...overrides
  }) as KnowledgeBase

const createLauncherApi = (): ToolLauncherApi => ({
  registerLaunchers: vi.fn(() => vi.fn())
})

describe('KnowledgeBaseToolRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.quickPanel.isVisible = false
    mocks.quickPanel.symbol = ''
    mocks.quickPanel.updateList.mockReset()
    mocks.knowledgeQueryOptions.mockReset()
    mocks.orgCatalog = { public: [], shared: [], owned: [] }
    mocks.language = 'en'
    mocks.translationSuffix = ''
    mocks.knowledgeBases = [
      createKnowledgeBase({ id: 'kb-1', name: 'Knowledge One', itemCount: 2 }),
      createKnowledgeBase({ id: 'kb-2', name: 'Knowledge Two', itemCount: 5 })
    ]
  })

  it('按目录来源显示本地、公共和分享标签，同名知识库仍可区分', async () => {
    mocks.knowledgeBases = [createKnowledgeBase({ id: 'kb-1', name: '同名知识库' })]
    mocks.orgCatalog.public = [{ id: 'orgkb:cHVibGlj', name: '同名知识库', description: null }]
    mocks.orgCatalog.shared = [{ id: 'orgkb:c2hhcmVk', name: '同名知识库', description: null }]
    const launcher = createLauncherApi()
    render(<KnowledgeBaseToolRuntime launcher={launcher} onSelect={vi.fn()} />)

    await waitFor(() => expect(launcher.registerLaunchers).toHaveBeenCalled())
    const items = vi.mocked(launcher.registerLaunchers).mock.calls.at(-1)![0][0].rootSearchItems!
    for (const [index, source] of ['本地', '公共', '分享'].entries()) {
      const view = render(
        <>
          <span>{items[index].label}</span>
          {items[index].suffix}
        </>
      )
      expect(screen.getByText('同名知识库')).toBeInTheDocument()
      expect(screen.getByText(source)).toBeInTheDocument()
      view.unmount()
    }
  })

  it('选中的知识库在来源标签上显示主题色选中样式', async () => {
    const launcher = createLauncherApi()
    render(
      <KnowledgeBaseToolRuntime
        launcher={launcher}
        configuredKnowledgeBaseIds={['kb-1', 'kb-2']}
        selectedBases={[mocks.knowledgeBases[0]]}
        onSelect={vi.fn()}
      />
    )

    await waitFor(() => expect(launcher.registerLaunchers).toHaveBeenCalled())
    const items = vi.mocked(launcher.registerLaunchers).mock.calls.at(-1)![0][0].rootSearchItems!
    const view = render(
      <>
        {items[0].suffix}
        {items[1].suffix}
      </>
    )
    const badges = screen.getAllByText('本地').map((text) => text.closest('[data-testid=badge]') as HTMLElement)
    expect(badges).toHaveLength(2)
    expect(badges[0].className).toContain('bg-primary/10')
    expect(badges[0].className).toContain('text-primary')
    expect(badges[0].querySelector('svg')).not.toBeNull()
    expect(badges[1].className).not.toContain('bg-primary/10')
    expect(badges[1].querySelector('svg')).toBeNull()
    view.unmount()
  })

  it('在知识库面板中提供组织目录的选择项', async () => {
    mocks.orgCatalog.public = [{ id: 'orgkb:b25l', name: '组织公共库', description: null, documentCount: 3 }]
    const launcher = createLauncherApi()
    render(<KnowledgeBaseToolRuntime launcher={launcher} onSelect={vi.fn()} />)
    await waitFor(() => {
      const calls = vi.mocked(launcher.registerLaunchers).mock.calls
      expect(calls.at(-1)?.[0][0].rootSearchItems).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 'knowledge-base:orgkb:b25l', label: '组织公共库', description: '3 docs' })
        ])
      )
    })
  })

  it('组织目录未提供文档数时不显示虚假的 0 文档', async () => {
    mocks.orgCatalog.shared = [{ id: 'orgkb:c2hhcmVk', name: '测试分享', description: null }]
    const launcher = createLauncherApi()
    render(<KnowledgeBaseToolRuntime launcher={launcher} onSelect={vi.fn()} />)

    await waitFor(() => {
      const calls = vi.mocked(launcher.registerLaunchers).mock.calls
      expect(calls.at(-1)?.[0][0].rootSearchItems).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'knowledge-base:orgkb:c2hhcmVk',
            label: '测试分享',
            description: undefined
          })
        ])
      )
    })
  })

  it('opens a multi-select knowledge panel instead of toggling all configured bases', async () => {
    const launcher = createLauncherApi()
    const onSelect = vi.fn()
    const quickPanel = { open: vi.fn() }
    const inputAdapter = {
      deleteTriggerRange: vi.fn(),
      focus: vi.fn(),
      getCursorOffset: () => 10,
      getText: () => '/knowledge',
      insertText: vi.fn()
    }

    render(
      <KnowledgeBaseToolRuntime
        launcher={launcher}
        configuredKnowledgeBaseIds={['kb-1', 'kb-2']}
        selectedBases={[mocks.knowledgeBases[1]]}
        onSelect={onSelect}
      />
    )

    await waitFor(() => expect(launcher.registerLaunchers).toHaveBeenCalled())

    const [knowledgeLauncher] = vi.mocked(launcher.registerLaunchers).mock.calls[0][0]

    knowledgeLauncher.action?.({
      inputAdapter,
      parentPanel: { list: [], symbol: '/' },
      quickPanel,
      queryAnchor: 0,
      source: 'root-panel',
      triggerInfo: { type: 'input', position: 0, originalText: '/knowledge' }
    } as never)

    expect(onSelect).not.toHaveBeenCalled()
    expect(inputAdapter.deleteTriggerRange).toHaveBeenCalledWith({ from: 0, to: 10 })
    expect(inputAdapter.focus).toHaveBeenCalled()

    const openedOptions = vi.mocked(quickPanel.open).mock.calls[0][0]
    expect(openedOptions.footerActions).toBeUndefined()
    const registeredFooterActions = vi.mocked(launcher.registerLaunchers).mock.calls[0][1]
    if (!registeredFooterActions) throw new Error('Expected the knowledge-base footer action to be registered')
    expect(registeredFooterActions).toEqual([
      expect.objectContaining({ id: 'knowledge-base:manage', ariaLabel: 'chat.input.knowledge_base_manage' })
    ])
    registeredFooterActions[0].action({} as never)
    expect(mocks.openRoute).toHaveBeenCalledWith('/app/knowledge')

    const panelList = openedOptions.list

    panelList[0].action?.({
      context: { symbol: ComposerPanelSymbol.KnowledgeBase },
      item: { ...panelList[0], isSelected: true }
    })

    expect(onSelect).toHaveBeenLastCalledWith([mocks.knowledgeBases[0], mocks.knowledgeBases[1]])

    panelList[1].action?.({
      context: { symbol: ComposerPanelSymbol.KnowledgeBase },
      item: { ...panelList[1], isSelected: false }
    })

    expect(onSelect).toHaveBeenLastCalledWith([mocks.knowledgeBases[0]])
  })

  it('does not leave an input listener after selecting from root search', async () => {
    const launcher = createLauncherApi()
    const onSelect = vi.fn()
    const subscribeInput = vi.fn(() => vi.fn())

    render(
      <KnowledgeBaseToolRuntime
        launcher={launcher}
        configuredKnowledgeBaseIds={['kb-1', 'kb-2']}
        selectedBases={[]}
        onSelect={onSelect}
      />
    )

    await waitFor(() => expect(launcher.registerLaunchers).toHaveBeenCalled())
    const [knowledgeLauncher] = vi.mocked(launcher.registerLaunchers).mock.calls.at(-1)![0]
    const rootSearchItem = knowledgeLauncher.rootSearchItems?.[0]
    if (!rootSearchItem) throw new Error('Expected a knowledge-base root search item')

    rootSearchItem.action?.({
      context: { symbol: ComposerPanelSymbol.Root, close: vi.fn() },
      inputAdapter: { getText: () => '', subscribeInput },
      item: rootSearchItem
    } as never)

    expect(onSelect).toHaveBeenCalledWith([mocks.knowledgeBases[0]])
    expect(subscribeInput).not.toHaveBeenCalled()
  })
})
