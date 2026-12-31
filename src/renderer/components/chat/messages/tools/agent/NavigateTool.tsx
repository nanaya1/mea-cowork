import {
  type LucideIcon,
  AlarmClock,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  ChartColumn,
  ClipboardList,
  Code,
  Compass,
  Cpu,
  Database,
  Download,
  FileText,
  Folder,
  Globe,
  Info,
  KeyRound,
  Keyboard,
  Languages,
  MessageCircle,
  NotebookPen,
  Package,
  Palette,
  PanelsTopLeft,
  Plug,
  Radio,
  Rocket,
  ScanText,
  Search,
  Settings,
  ShoppingCart,
  Smartphone,
  Terminal,
  User,
  Wrench
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useOptionalMessageListActions } from '../../MessageListProvider'
export { isKnownNavigationPath } from '@shared/utils/navigationPath'

interface NavigateToolInput {
  path?: string
  query?: Record<string, string>
}

const ROUTE_LABELS: Record<string, { icon: LucideIcon; labelKey: string }> = {
  // Top-level pages
  '/app/chat': { icon: MessageCircle, labelKey: 'agent.session.group.conversation' },
  '/app/scheduled-tasks': { icon: AlarmClock, labelKey: 'settings.scheduledTasks.title' },
  '/app/paintings': { icon: Palette, labelKey: 'title.paintings' },
  '/app/translate': { icon: Languages, labelKey: 'title.translate' },
  '/app/files': { icon: Folder, labelKey: 'title.files' },
  '/app/notes': { icon: NotebookPen, labelKey: 'title.notes' },
  '/app/knowledge': { icon: BookOpen, labelKey: 'title.knowledge' },
  '/app/mini-app': { icon: Package, labelKey: 'title.apps' },
  '/app/code': { icon: Code, labelKey: 'title.code' },
  '/app/launchpad': { icon: Rocket, labelKey: 'title.launchpad' },
  '/app/agents': { icon: Bot, labelKey: 'agent.sidebar_title' },

  // Settings pages
  '/settings/general': { icon: Settings, labelKey: 'settings.general.common.title' },
  '/settings/provider': { icon: KeyRound, labelKey: 'settings.provider.title' },
  '/settings/model': { icon: Cpu, labelKey: 'settings.model' },
  '/settings/local-models': { icon: Package, labelKey: 'settings.dependencies.localModels.title' },
  '/settings/appearance': { icon: Palette, labelKey: 'settings.appearance.title' },
  '/settings/notifications': { icon: Bell, labelKey: 'settings.notification.title' },
  '/settings/data': { icon: Database, labelKey: 'settings.data.title' },
  '/settings/mcp': { icon: Plug, labelKey: 'agent.settings.toolsMcp.mcp.tab' },
  '/settings/websearch': { icon: Search, labelKey: 'settings.tool.websearch.title' },
  '/settings/api-gateway': { icon: Globe, labelKey: 'apiGateway.title' },
  '/settings/device-connections': { icon: Smartphone, labelKey: 'deviceConnections.title' },
  '/settings/file-processing': {
    icon: FileText,
    labelKey: 'settings.tool.file_processing.features.document_to_markdown.title'
  },
  '/settings/ocr': { icon: ScanText, labelKey: 'settings.tool.file_processing.features.image_to_text.title' },
  '/settings/shortcut': { icon: Keyboard, labelKey: 'settings.shortcuts.title' },
  '/settings/quick-assistant': { icon: PanelsTopLeft, labelKey: 'settings.quickAssistant.title' },
  '/settings/about': { icon: Info, labelKey: 'settings.about.label' },
  '/settings/channels': { icon: Radio, labelKey: 'settings.channels.title' },
  '/settings/code-execution': { icon: Terminal, labelKey: 'chat.settings.code_execution.title' },
  '/settings/dependencies': { icon: Wrench, labelKey: 'settings.dependencies.title' },
  '/settings/skills': { icon: Briefcase, labelKey: 'settings.skills.title' },
  '/settings/usage': { icon: ChartColumn, labelKey: 'settings.usage.title' },
  '/settings/profile': { icon: User, labelKey: 'settings.profile.title' },

  // MCP sub-pages
  '/settings/mcp/servers': { icon: ClipboardList, labelKey: 'settings.mcp.title' },
  '/settings/mcp/builtin': { icon: Package, labelKey: 'settings.mcp.builtinServers' },
  '/settings/mcp/marketplaces': { icon: ShoppingCart, labelKey: 'settings.mcp.marketplaces' },
  '/settings/mcp/npx-search': { icon: Search, labelKey: 'settings.mcp.searchNpx' },
  '/settings/mcp/mcp-install': { icon: Download, labelKey: 'settings.mcp.install' },
  '/settings/mcp/settings': { icon: Settings, labelKey: 'settings.mcp.system' }
}

// Sorted by path length descending for longest prefix match
const SORTED_ROUTES = Object.entries(ROUTE_LABELS).sort((a, b) => b[0].length - a[0].length)

function getRouteInfo(path: string): { icon: LucideIcon; labelKey?: string; label?: string } {
  // Exact match first
  if (ROUTE_LABELS[path]) return ROUTE_LABELS[path]

  // Strip query string for matching
  const cleanPath = path.split('?')[0]
  if (ROUTE_LABELS[cleanPath]) return ROUTE_LABELS[cleanPath]

  // Longest prefix match
  for (const [route, info] of SORTED_ROUTES) {
    if (cleanPath.startsWith(route + '/') || cleanPath === route) return info
  }

  return { icon: Compass, label: path }
}

/**
 * Inline navigate button rendered directly in message content.
 * Not a Collapse item — rendered as a simple clickable button.
 */
export function NavigateToolInline({
  input,
  output
}: {
  input?: NavigateToolInput | Record<string, unknown>
  output?: unknown
}) {
  const typedInput = input as NavigateToolInput | undefined
  const basePath = typedInput?.path ?? ''
  const queryObj = typedInput?.query

  // Build full path with query params
  let fullPath = basePath
  if (queryObj && typeof queryObj === 'object' && Object.keys(queryObj).length > 0) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(queryObj)) {
      if (typeof value === 'string') {
        params.set(key, value)
      }
    }
    const qs = params.toString()
    if (qs) {
      fullPath = `${basePath}?${qs}`
    }
  }

  const routeInfo = getRouteInfo(fullPath)
  const { t } = useTranslation()

  const outputText =
    output && typeof output === 'string'
      ? output
      : Array.isArray(output)
        ? (output as Array<{ text?: string }>)
            .map((o) => o?.text)
            .filter(Boolean)
            .join('')
        : ''
  const isSuccess = outputText.includes('Navigate link created')

  const navigateToRoute = useOptionalMessageListActions()?.navigateToRoute

  const handleClick = () => {
    if (!basePath || !navigateToRoute) return
    void navigateToRoute({ path: basePath, query: queryObj })
  }

  return (
    <button
      onClick={handleClick}
      disabled={!basePath || !navigateToRoute}
      className="my-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-solid border-border bg-muted px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-muted"
      type="button">
      <routeInfo.icon aria-hidden className="h-3.5 w-3.5 opacity-60" />
      <span>{routeInfo.labelKey ? t(routeInfo.labelKey) : routeInfo.label}</span>
      {isSuccess && <span className="text-success">✓</span>}
    </button>
  )
}
