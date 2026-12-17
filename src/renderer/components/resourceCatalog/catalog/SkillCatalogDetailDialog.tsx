import { Check, Download, FileText, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { AppMarkdown } from '@renderer/components/markdown'
import type { OrgSkillItem } from '@renderer/hooks/useOrgSkills'

import { CatalogDetailDialog, type CatalogDetailProps } from '../CatalogDetailDialog'

interface SkillCatalogDetailProps extends CatalogDetailProps {
  version: string | null
  guide?: string | null
  loading?: boolean
  onRetry?: () => void
  installed: boolean
  installing: boolean
  disabled?: boolean
  status?: string
  onInstall?: () => void
}

export function SkillCatalogDetailDialog({
  name,
  avatar,
  description,
  version,
  fields,
  guide,
  loading,
  onRetry,
  installed,
  installing,
  disabled,
  status,
  onInstall,
  onClose
}: SkillCatalogDetailProps) {
  const { t } = useTranslation()
  const [original, setOriginal] = useState(false)
  const versionLabel = version ? version.replace(/^(?!v)/i, 'v') : t('settings.skills.remote.unknownVersion')
  const info: CatalogDetailProps['fields'] = [[t('workspace.skill_catalog.version'), versionLabel], ...fields]

  return (
    <CatalogDetailDialog
      name={name}
      avatar={avatar}
      description={description}
      fields={info}
      onClose={onClose}
      actions={
        status ? (
          <p className="mt-2 text-muted-foreground">{status}</p>
        ) : (
          <Button
            size="sm"
            className="mt-2 h-8 min-w-24 gap-2 rounded-lg"
            disabled={disabled || installed || installing || !onInstall}
            onClick={onInstall}>
            {installing ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : installed ? (
              <Check className="size-4" />
            ) : (
              <Download className="size-4" />
            )}
            {installed
              ? t('workspace.skill_catalog.installed')
              : installing
                ? t('library.org_skill.installing')
                : t('settings.skills.install')}
          </Button>
        )
      }>
      {loading && <p role="status">{t('common.loading')}</p>}
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
      {guide && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-semibold">
              <FileText className="size-4" />
              {t('library.skill_detail.overview')}
            </h3>
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setOriginal(!original)}>
              {original ? t('common.preview') : t('library.skill_detail.show_original')}
            </Button>
          </div>
          <div className="overflow-x-auto rounded-2xl bg-muted/60 p-5 text-[13px] leading-relaxed">
            {original ? <pre className="whitespace-pre-wrap">{guide}</pre> : <AppMarkdown>{guide}</AppMarkdown>}
          </div>
        </section>
      )}
    </CatalogDetailDialog>
  )
}

export function OrgSkillDetailDialog({
  skill,
  ...actions
}: { skill: OrgSkillItem } & Pick<
  SkillCatalogDetailProps,
  'installed' | 'installing' | 'status' | 'onInstall' | 'onClose'
>) {
  const { t } = useTranslation()
  return (
    <SkillCatalogDetailDialog
      name={skill.name}
      avatar={{ colorKey: skill.resourceId ?? skill.slug, name: skill.name, iconUrl: skill.iconUrl }}
      description={skill.description}
      version={skill.version}
      fields={[
        [t('marketplace.categories'), skill.categories?.map((item) => item.name).join(' · ')],
        [t('library.config.basic.tags'), skill.tags?.map((item) => item.name).join(' · ')]
      ]}
      {...actions}
    />
  )
}
