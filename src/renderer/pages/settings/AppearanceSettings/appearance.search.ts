import type { SettingsSearchEntry } from '../settingsSearch/types'

// Indexed rows = statically visible actionable rows (D8). Platform-gated rows
// (system title bar on Linux, transparent window on macOS) and config-gated
// rows (code-execution timeout, code-editor sub-switches) stay out — their
// anchors may not exist when jumping.
export const route = '/settings/appearance'

export const entries: SettingsSearchEntry[] = [
  {
    anchorId: 'theme-mode',
    titleKey: 'settings.theme.title',
    groupKey: 'settings.theme.title',
    aliases: ['dark mode', '深色模式', '浅色模式', 'light mode']
  },
  {
    anchorId: 'theme-color-primary',
    titleKey: 'settings.theme.color_primary',
    groupKey: 'settings.theme.title'
  }
]
