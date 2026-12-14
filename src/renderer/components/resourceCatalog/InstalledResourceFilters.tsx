import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'

const options = [
  ['all', 'common.all'],
  ['enabled', 'common.enabled'],
  ['disabled', 'library.config.tools.inactive_badge'],
  ['builtin', 'workspace.skillsConnectors.sources.builtin']
] as const

export type InstalledResourceFilter = (typeof options)[number][0]

export function matchesInstalledFilter(filter: InstalledResourceFilter, enabled: boolean, builtin: boolean) {
  switch (filter) {
    case 'enabled':
      return enabled
    case 'disabled':
      return !enabled
    case 'builtin':
      return builtin
    case 'all':
      return true
  }
}

interface Props {
  value: InstalledResourceFilter
  onChange: (value: InstalledResourceFilter) => void
}

export function InstalledResourceFilters({ value, onChange }: Props) {
  const { t } = useTranslation()
  return (
    <div role="tablist" aria-label={t('settings.mcp.filter.label')} className="flex min-w-0 flex-wrap gap-1">
      {options.map(([id, label]) => (
        <Button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          variant={value === id ? 'secondary' : 'ghost'}
          size="sm"
          className="h-8 rounded-md px-3 font-normal"
          onClick={() => onChange(id)}>
          {t(label)}
        </Button>
      ))}
    </div>
  )
}
