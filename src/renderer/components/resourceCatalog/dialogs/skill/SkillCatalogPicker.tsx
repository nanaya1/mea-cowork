import { FolderSearch, Import, Search, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { getSkillDisplayName } from '@shared/data/api/schemas/skills'
import type { InstalledSkill } from '@shared/data/types/agent'
import { isRuntimeBuiltinSkill } from '@shared/utils/skill'

import { CapabilityIconTile, type CapabilityItem, CapabilityList } from '../components/CapabilityList'
import { ImportSkillDialog } from './ImportSkillDialog'
import { SkillMarketplaceDialog } from './SkillMarketplaceDialog'
import { SystemSkillDialog } from './SystemSkillDialog'

type SkillCatalogPickerProps = {
  mode: 'create' | 'edit'
  skills: InstalledSkill[]
  loading: boolean
  selectedIds: readonly string[]
  onSelectedIdsChange: (ids: string[]) => void
  emptyLabel: ReactNode
  portalContainer: HTMLElement | null
  disabled?: boolean
  showDetails?: boolean
  allowAdd?: boolean
  trailingItem?: ReactNode
}

const skillIcon = (
  <CapabilityIconTile>
    <Zap size={13} strokeWidth={1.6} />
  </CapabilityIconTile>
)

/**
 * Runtime-only builtins are injected by the runtime and hidden here. Other builtins
 * can be explicitly selected like any other skill.
 */
export function SkillCatalogPicker({
  mode,
  skills,
  loading,
  selectedIds,
  onSelectedIdsChange,
  emptyLabel,
  portalContainer,
  disabled = false,
  showDetails = false,
  allowAdd = true
}: SkillCatalogPickerProps) {
  const { t, i18n } = useTranslation()
  const locale = i18n?.resolvedLanguage ?? i18n?.language
  const [marketplaceOpen, setMarketplaceOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [systemSkillOpen, setSystemSkillOpen] = useState(false)
  const availableSkills = useMemo(
    () => skills.filter((skill) => skill.isGlobalEnabled && !isRuntimeBuiltinSkill(skill)),
    [skills]
  )

  const items = useMemo<CapabilityItem[]>(
    () =>
      availableSkills.map((skill) => {
        const builtin = skill.source === 'builtin'
        return {
          id: skill.id,
          name: getSkillDisplayName(skill, locale),
          description: skill.description,
          icon: skillIcon,
          locked: false,
          badge: builtin ? t('library.config.dialogs.create.capability.builtin_badge') : undefined,
          meta: showDetails ? (
            <>
              <span>{skill.version ? `v${skill.version}` : '版本未提供'}</span>
              <span>{skill.isGlobalEnabled ? '已开启' : '已关闭'}</span>
              {skill.sourceTags?.length ? <span>{skill.sourceTags.slice(0, 2).join(' · ')}</span> : null}
            </>
          ) : undefined
        }
      }),
    [availableSkills, locale, showDetails, t]
  )
  const changeSelection = (ids: string[]) => {
    if (mode === 'edit') return onSelectedIdsChange(ids)
    const selectable = new Set(items.filter((item) => !item.locked).map((item) => item.id))
    onSelectedIdsChange(ids.filter((id) => selectable.has(id)))
  }

  return (
    <CapabilityList
      items={items}
      selectedIds={selectedIds}
      onSelectedIdsChange={changeSelection}
      searchPlaceholder={t('library.config.dialogs.create.capability.search')}
      addLabel={t('library.skill_add.add')}
      addActions={
        allowAdd
          ? [
              {
                id: 'online',
                label: t('library.skill_add.online_search'),
                icon: <Search />,
                onSelect: () => setMarketplaceOpen(true)
              },
              {
                id: 'import',
                label: t('library.skill_add.local_import'),
                icon: <Import />,
                onSelect: () => setImportOpen(true)
              },
              {
                id: 'system',
                label: t('library.skill_add.system_search'),
                icon: <FolderSearch />,
                onSelect: () => setSystemSkillOpen(true)
              }
            ]
          : []
      }
      emptyLabel={emptyLabel}
      portalContainer={portalContainer}
      loading={loading}
      disabled={disabled}>
      <SkillMarketplaceDialog open={marketplaceOpen} onOpenChange={setMarketplaceOpen} />
      <ImportSkillDialog open={importOpen} onOpenChange={setImportOpen} />
      <SystemSkillDialog
        mode="agent-create"
        open={systemSkillOpen}
        onOpenChange={setSystemSkillOpen}
        selectedSkillIds={selectedIds}
        onEnabled={(skillId) => onSelectedIdsChange(Array.from(new Set([...selectedIds, skillId])))}
      />
    </CapabilityList>
  )
}
