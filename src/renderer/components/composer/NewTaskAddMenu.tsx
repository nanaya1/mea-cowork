import { BookOpen, Check, ChevronRight, FileUp, Hammer, Plus, Search, Wrench } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { Popover, PopoverContent, PopoverTrigger } from '@cherrystudio/ui'
import { useComposerToolLauncherController } from '@renderer/components/composer/ComposerToolRuntime'
import type { ComposerUnifiedPanelControl } from '@renderer/components/composer/quickPanel'
import type { ComposerToolLauncher } from '@renderer/components/composer/toolLauncher'
import { ATTACHMENT_TOOLBAR_MANIFEST } from '@renderer/components/composer/tools/toolbarManifests'
import { McpLogo } from '@renderer/components/icons/SvgIcon'
import { type QuickPanelInputAdapter, type QuickPanelListItem, useQuickPanel } from '@renderer/components/QuickPanel'
import { CatalogAvatar } from '@renderer/components/resourceCatalog/CatalogCard'
import { openRoute } from '@renderer/services/mainWindowNavigation'
import { cn } from '@renderer/utils/style'

export type NewTaskAddMenuKind = 'engineer' | 'skill' | 'connector' | 'knowledge'

export interface NewTaskAddMenuProps {
  inputAdapter?: QuickPanelInputAdapter
  unifiedPanelControl?: ComposerUnifiedPanelControl
  engineerLauncherId?: string
  /** MEA:new-task-add-menu 任务对话框不提供技能入口，新建任务页仍保留。 */
  hideSkills?: boolean
}

const rows: Array<{ kind: NewTaskAddMenuKind; label: string; icon: ReactNode }> = [
  { kind: 'engineer', label: '工程师', icon: <Wrench size={17} /> },
  { kind: 'skill', label: '技能', icon: <Hammer size={17} /> },
  // MEA:new-task-add-menu 连接器与输入框工具栏保持一致，使用默认 MCP 图标。
  { kind: 'connector', label: '连接器', icon: <McpLogo width={17} height={17} /> },
  { kind: 'knowledge', label: '知识库', icon: <BookOpen size={17} /> }
]

/** 新建任务页专用的添加菜单，保持通用 QuickPanel 的行为与样式不变。 */
export function NewTaskAddMenu({
  inputAdapter,
  unifiedPanelControl,
  engineerLauncherId,
  hideSkills
}: NewTaskAddMenuProps) {
  const [open, setOpen] = useState(false)
  const [activeKind, setActiveKind] = useState<NewTaskAddMenuKind | null>(null)
  const [search, setSearch] = useState('')
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const submenuLeaveTimerRef = useRef<number | null>(null)
  const { getLaunchers, dispatchLauncher } = useComposerToolLauncherController()
  const quickPanel = useQuickPanel()
  const launchers = getLaunchers()
  const itemsByKind = useMemo(() => {
    const find = (id: string) => launchers.find((launcher) => launcher.id === id)
    return {
      engineer: find(engineerLauncherId ?? '')?.submenu ?? [],
      skill: find('agent-skills')?.rootSearchItems ?? [],
      connector: find('mcp-status')?.rootSearchItems ?? [],
      knowledge: find('knowledge-base')?.rootSearchItems ?? []
    }
  }, [engineerLauncherId, launchers])
  const triggerRef = useRef<HTMLButtonElement>(null)
  const visibleRows = rows.filter(
    (row) => (row.kind !== 'engineer' || engineerLauncherId) && !(hideSkills && row.kind === 'skill')
  )
  const menuWidth = 184
  const submenuSide = anchorRect && anchorRect.left + menuWidth + 278 + 8 <= window.innerWidth ? 'right' : 'left'

  // Only kick off lazy data loading once per menu opening. `getLaunchers()` may
  // return a new array after every store update, so including it in this effect's
  // dependency list can repeatedly call `prepare()` while the list is still empty.
  useEffect(() => {
    if (!open) return
    if (!hideSkills) launchers.find((launcher) => launcher.id === 'agent-skills')?.prepare?.()
    launchers.find((launcher) => launcher.id === 'mcp-status')?.prepare?.()
    launchers.find((launcher) => launcher.id === 'knowledge-base')?.prepare?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hideSkills])

  // MEA:new-task-add-menu 一级项点击只展开现有二级菜单，不再打开统一面板弹窗。
  const handleRowClick = (kind: NewTaskAddMenuKind) => {
    if (submenuLeaveTimerRef.current) {
      window.clearTimeout(submenuLeaveTimerRef.current)
      submenuLeaveTimerRef.current = null
    }
    setActiveKind(kind)
  }
  const selectItem = (kind: NewTaskAddMenuKind, item: QuickPanelListItem | ComposerToolLauncher) => {
    if (kind === 'engineer') {
      const launcher = item as ComposerToolLauncher
      launcher.action?.({ quickPanel, inputAdapter, source: 'popover' })
    } else {
      const quickPanelItem = item as QuickPanelListItem
      quickPanelItem.action?.({ context: quickPanel, action: 'click', item: quickPanelItem, inputAdapter })
    }
    inputAdapter?.focus()
    setOpen(false)
    setActiveKind(null)
  }
  const browse = (kind: NewTaskAddMenuKind) => {
    setOpen(false)
    setActiveKind(null)
    if (kind === 'knowledge') {
      openRoute('/app/knowledge')
      return
    }
    openRoute('/app/skills-connectors', { tab: kind })
  }
  const browseLabel: Record<NewTaskAddMenuKind, string> = {
    engineer: '浏览工程师市场',
    skill: '浏览技能市场',
    connector: '浏览连接器市场',
    knowledge: '浏览知识库'
  }
  const handleRowEnter = (kind: NewTaskAddMenuKind) => {
    if (submenuLeaveTimerRef.current) {
      window.clearTimeout(submenuLeaveTimerRef.current)
      submenuLeaveTimerRef.current = null
    }
    setActiveKind(kind)
  }

  useEffect(
    () => () => {
      if (submenuLeaveTimerRef.current) window.clearTimeout(submenuLeaveTimerRef.current)
    },
    []
  )

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setActiveKind(null)
      }}>
      <div
        className="relative shrink-0"
        onPointerLeave={() => {
          if (!open) setActiveKind(null)
        }}>
        <PopoverTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-label="添加工程师、技能、连接器或附件"
            aria-expanded={open}
            className="flex size-[30px] items-center justify-center rounded-[10px] text-[#49636c] transition-colors hover:bg-[#f0f4f5] hover:text-[#087668]"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              setAnchorRect(triggerRef.current?.getBoundingClientRect() ?? null)
              setActiveKind(null)
            }}>
            <Plus size={19} />
          </button>
        </PopoverTrigger>

        <PopoverContent side="top" align="start" sideOffset={6} surface="bare" className="overflow-visible p-0">
          <div className="w-[184px] overflow-visible rounded-[15px] border border-[#e0e6e7] bg-white p-[7px] shadow-[0_8px_30px_rgba(22,41,47,0.07),0_1px_5px_rgba(22,41,47,0.03)]">
            <button
              type="button"
              className="flex h-[39px] w-full items-center gap-[9px] rounded-[9px] px-[11px] text-left text-sm text-[#26373b] hover:bg-[#f0f4f4]"
              onClick={() => {
                const attachmentLauncher = launchers.find(
                  (launcher) => launcher.id === ATTACHMENT_TOOLBAR_MANIFEST.toolbar.id
                )
                if (attachmentLauncher) {
                  dispatchLauncher(attachmentLauncher, { source: 'popover', inputAdapter })
                } else {
                  unifiedPanelControl?.open({ launcherId: ATTACHMENT_TOOLBAR_MANIFEST.toolbar.id })
                }
                inputAdapter?.focus()
                setOpen(false)
              }}>
              <FileUp size={17} />
              <span>添加文件</span>
            </button>
            <div className="mx-0.5 mb-1.5 mt-2 h-px bg-[#edf1f2]" />
            {visibleRows.map(({ kind, label, icon }) => (
              <div key={kind} className="relative" onMouseEnter={() => handleRowEnter(kind)}>
                <button
                  type="button"
                  aria-expanded={activeKind === kind}
                  className={cn(
                    'flex h-[39px] w-full items-center gap-[9px] rounded-[9px] px-[11px] text-left text-sm text-[#26373b] hover:bg-[#f0f4f4]',
                    activeKind === kind && 'bg-[#f0f4f4]'
                  )}
                  onFocus={() => handleRowEnter(kind)}
                  onClick={() => handleRowClick(kind)}>
                  {icon}
                  <span>{label}</span>
                  <span className="ml-auto">
                    <ChevronRight size={14} />
                  </span>
                </button>

                {activeKind === kind ? (
                  <div
                    onMouseEnter={() => {
                      if (submenuLeaveTimerRef.current) window.clearTimeout(submenuLeaveTimerRef.current)
                    }}
                    onMouseLeave={() => {
                      submenuLeaveTimerRef.current = window.setTimeout(() => setActiveKind(null), 120)
                    }}
                    className={cn(
                      'absolute top-1/2 flex h-[min(294px,calc(100vh-16px))] max-h-[calc(100vh-16px)] w-[278px] -translate-y-1/2 flex-col gap-[7px] overflow-hidden rounded-[15px] border border-[#e0e6e7] bg-white p-[7px] shadow-[0_8px_30px_rgba(22,41,47,0.07),0_1px_5px_rgba(22,41,47,0.03)]',
                      submenuSide === 'right' ? 'left-[calc(100%+4px)]' : 'right-[calc(100%+4px)]'
                    )}>
                    <label className="flex h-[35px] shrink-0 items-center gap-2 rounded-[9px] bg-[#f5f7f7] px-2.5 text-[#6b7d82]">
                      <Search size={16} />
                      <input
                        autoFocus
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder={`搜索${label}`}
                        aria-label={`搜索${label}`}
                        className="min-w-0 flex-1 bg-transparent text-sm text-[#26373b] outline-none placeholder:text-[#9aa9ad]"
                      />
                    </label>
                    <div className="min-h-0 flex-1 overflow-y-auto">
                      {itemsByKind[kind]
                        .filter((item) => {
                          const text = typeof item.label === 'string' ? item.label : ''
                          return !search || text.toLowerCase().includes(search.toLowerCase())
                        })
                        .map((item) => {
                          const selected =
                            ('isSelected' in item && item.isSelected) || ('active' in item && Boolean(item.active))
                          const suffix = 'suffix' in item ? item.suffix : undefined
                          return (
                            <button
                              key={item.id}
                              type="button"
                              disabled={item.disabled}
                              aria-pressed={'isSelected' in item ? selected : undefined}
                              className="flex min-h-[37px] w-full shrink-0 items-center gap-[9px] rounded-[9px] px-[9px] py-[5px] text-left text-[13.5px] text-[#26373b] hover:bg-[#edf6f3]"
                              onClick={() => selectItem(kind, item)}>
                              <span className="flex size-[23px] shrink-0 items-center justify-center overflow-hidden [&>span]:!size-[23px] [&>span]:!rounded-[6px] [&>span]:!text-[13.5px] [&_svg]:!size-3.5">
                                {'resourceAvatar' in item && item.resourceAvatar ? (
                                  <CatalogAvatar {...item.resourceAvatar} />
                                ) : (
                                  (item.icon ?? icon)
                                )}
                              </span>
                              <span className="min-w-0 truncate">{item.label}</span>
                              <span className="ml-auto flex shrink-0 items-center text-[#6b7d82] [&>svg]:size-3.5">
                                {suffix ?? (selected ? <Check /> : null)}
                              </span>
                            </button>
                          )
                        })}
                      {itemsByKind[kind].length === 0 ? (
                        <div className="px-2.5 py-4 text-center text-xs text-[#8a9a9e]">暂无可用{label}</div>
                      ) : null}
                    </div>
                    <div className="mt-auto border-t border-[#edf1f2] pt-1.5">
                      <button
                        type="button"
                        className="flex min-h-[37px] w-full shrink-0 items-center gap-[9px] rounded-[9px] px-[9px] py-[5px] text-left text-[13.5px] text-[#34484d] hover:bg-[#edf6f3]"
                        onClick={() => browse(kind)}>
                        <span>{browseLabel[kind]}</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </PopoverContent>
      </div>
    </Popover>
  )
}
