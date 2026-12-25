import {
  Activity,
  Archive,
  CloudCog,
  Keyboard,
  FileBox,
  FileCode,
  Globe,
  HardDrive,
  Info,
  // MonitorSmartphone, // 设备连接入口已下线（见下方注释项）
  MousePointer,
  Palette,
  RadioTower,
  Search,
  Settings2,
  Terminal,
  UserRoundCog,
  Zap
} from 'lucide-react'
import type { ReactNode } from 'react'
import { createElement } from 'react'

import { parseAppRouteUrl } from '@renderer/utils/appRouteUrl'
import { isSettingsPath } from '@shared/data/types/settingsPath'

/** Resolve the section label without changing the default settings tab title. */
export function getSettingsSectionTitleKey(url: string): string | undefined {
  if (!isSettingsPath(url)) return undefined
  const pathname = parseAppRouteUrl(url)?.pathname
  if (pathname === undefined) return undefined
  return (
    settingsMenu.find(({ route }) => pathname === route || pathname.startsWith(`${route}/`))?.titleKey ??
    (pathname === '/settings/search' ? 'common.search' : undefined)
  )
}
export interface SettingsMenuEntry {
  /** Settings section route; also the aggregation key for `.search.ts` leaves */
  route: string
  /** i18n key of the menu title — always searchable as the section baseline */
  titleKey: string
  icon: ReactNode
  /** Group title key (`settings.menuGroups.*`); omitted for the ungrouped head section */
  groupKey?: string
}

// MEA：设置侧栏与搜索索引共用隐藏清单，避免搜索重新暴露已隐藏入口。
// export const MEA_HIDDEN_SETTINGS_ROUTES: readonly string[] = ['/settings/mcp', '/settings/skills']
export const MEA_HIDDEN_SETTINGS_ROUTES: readonly string[] = [
  '/settings/mcp',
  '/settings/skills',
  '/settings/scheduled-tasks',
  '/settings/selection-assistant',
  '/settings/screenshot'
]
export const BUILTIN_TOOLS_GROUP_KEY = 'settings.menuGroups.builtinTools'

/**
 * Single source of truth for the settings sidebar menu.
 * Array order = menu render order = search tie-break order.
 * Adding a settings section requires registering it here, which also makes its
 * title searchable — the settings search baseline is structural, not manual.
 */
export const settingsMenu: readonly SettingsMenuEntry[] = [
  // start =============基础设置分组（无分组）已下线，改为「个人」分组，且不再作为搜索索引。
  {
    route: '/settings/general',
    titleKey: 'settings.general.common.title',
    icon: createElement(Settings2),
    groupKey: 'settings.menuGroups.personal'
  },
  { route: '/settings/profile', titleKey: 'settings.profile.title', icon: createElement(UserRoundCog) },
  {
    route: '/settings/appearance',
    titleKey: 'settings.appearance.title',
    icon: createElement(Palette)
    // groupKey: 'settings.menuGroups.personal'
  },

  {
    route: '/settings/shortcut',
    titleKey: 'settings.shortcuts.title',
    icon: createElement(Keyboard)
    // groupKey: 'settings.menuGroups.automation'
  },
  // { route: '/settings/quick-assistant', titleKey: 'settings.quickAssistant.title', icon: createElement(PictureInPicture2) },
  // { route: '/settings/api-gateway', titleKey: 'apiGateway.title', icon: createElement(GatewayIcon) },
  // MEA：远端知识从「工具」分组提升为设置侧栏顶部无分组入口（改名「远端知识」）。
  // {
  //   route: '/settings/remote-knowledge',
  //   titleKey: 'settings.remoteKnowledge.title',
  //   icon: createElement(TextSearch)
  // },
  // {
  //   route: '/settings/mcp',
  //   titleKey: 'agent.settings.toolsMcp.mcp.tab',
  //   icon: createElement(McpLogo, { width: 16, height: 16, className: 'text-foreground' }),
  //   groupKey: 'settings.menuGroups.capabilities'
  // },
  // {
  //   route: '/settings/skills',
  //   titleKey: 'settings.skills.title',
  //   icon: createElement(ToolCase),
  //   groupKey: 'settings.menuGroups.capabilities'
  // },
  // end =============基础设置分组（无分组）已下线，改为「个人」分组，且不再作为搜索索引。

  // start =============内置工具分组（不含「远端知识」）已下线，改为「工具」分组，且不再作为搜索索引。
  {
    route: '/settings/provider',
    titleKey: 'settings.provider.title',
    icon: createElement(CloudCog),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/channels',
    titleKey: 'settings.channels.title',
    icon: createElement(RadioTower),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  // {
  //   route: '/settings/model',
  //   titleKey: 'settings.model',
  //   icon: createElement(Package),
  //   groupKey: BUILTIN_TOOLS_GROUP_KEY
  // },
  {
    route: '/settings/computer-use',
    titleKey: 'settings.computerUse.title',
    icon: createElement(MousePointer),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/browser',
    titleKey: 'settings.browser.title',
    icon: createElement(Globe),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/websearch',
    titleKey: 'settings.tool.websearch.title',
    icon: createElement(Search),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/file-processing',
    titleKey: 'settings.tool.file_processing.features.document_to_markdown.title',
    icon: createElement(FileCode),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  {
    route: '/settings/prompts',
    titleKey: 'settings.prompts.title',
    icon: createElement(Zap),
    groupKey: BUILTIN_TOOLS_GROUP_KEY
  },
  // end =============内置工具分组（不含「远端知识」）已下线，改为「工具」分组，且不再作为搜索索引。
  {
    route: '/settings/data',
    titleKey: 'settings.data.title',
    icon: createElement(HardDrive),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/archive',
    titleKey: 'settings.data.trash.title',
    icon: createElement(Archive),
    groupKey: 'settings.menuGroups.personal'
  },
  {
    route: '/settings/usage',
    titleKey: 'settings.usage.title',
    icon: createElement(Activity),
    groupKey: 'settings.menuGroups.personal'
  },
  // {
  //   route: '/settings/device-connections',
  //   titleKey: 'deviceConnections.title',
  //   icon: createElement(MonitorSmartphone),
  //   groupKey: 'settings.menuGroups.automation'
  // },
  // {
  //   route: '/settings/selection-assistant',
  //   titleKey: 'selection.name',
  //   icon: createElement(TextCursorInput),
  //   groupKey: 'settings.menuGroups.automation'
  // },
  // {
  //   route: '/settings/screenshot',
  //   titleKey: 'settings.screenshot.title',
  //   icon: createElement(Crop),
  //   groupKey: 'settings.menuGroups.automation'
  // },
  // start =============系统设置分组（无分组）已下线，改为「系统」分组，且不再作为搜索索引。
  {
    route: '/settings/dependencies',
    titleKey: 'settings.dependencies.title',
    icon: createElement(Terminal),
    groupKey: 'settings.menuGroups.system'
  },
  {
    route: '/settings/local-models',
    titleKey: 'settings.dependencies.localModels.title',
    icon: createElement(FileBox),
    groupKey: 'settings.menuGroups.system'
  },
  {
    route: '/settings/about',
    titleKey: 'settings.about.label',
    icon: createElement(Info),
    groupKey: 'settings.menuGroups.system'
  }
  // end =============系统设置分组（无分组）已下线，改为「系统」分组，且不再作为搜索索引。
]
