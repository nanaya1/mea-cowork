import { Check, Download, FileText, LoaderCircle, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'
import { AppMarkdown } from '@renderer/components/markdown'
import type { OrgSkillItem } from '@renderer/hooks/useOrgSkills'
import { hasSkillUpdate } from '@shared/skillVersion'

import { CatalogDetailDialog, type CatalogDetailProps } from '../CatalogDetailDialog'

export function useMarketFields() {
  const { t } = useTranslation()
  return (data: {
    author?: string | null
    industry?: string
    domain?: string
    updated?: string | null
    downloadCount?: number | null
  }): CatalogDetailProps['fields'] => [
    [t('marketplace.author'), data.author?.trim() || '—'],
    [t('workspace.skillhub.industry'), data.industry || '—'],
    [t('workspace.skillhub.domain'), data.domain || '—'],
    [t('knowledge.data_source.table.columns.updated_at'), data.updated?.trim().slice(0, 10) || '—'],
    [t('marketplace.downloads'), data.downloadCount?.toString() ?? '—']
  ]
}

interface SkillCatalogDetailProps extends CatalogDetailProps {
  version: string | null
  guide?: string | null
  loading?: boolean
  onRetry?: () => void
  installedVersion?: string | null
  installed: boolean
  installing: boolean
  disabled?: boolean
  status?: string
  updateAvailableOverride?: boolean
  onInstall?: () => void
  children?: ReactNode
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
  installedVersion,
  installed,
  installing,
  disabled,
  status,
  updateAvailableOverride,
  onInstall,
  children,
  onClose
}: SkillCatalogDetailProps) {
  const updateAvailable =
    installed && !!onInstall && !!version && (updateAvailableOverride ?? hasSkillUpdate(installedVersion, version))
  const { t } = useTranslation()
  const [original, setOriginal] = useState(false)
  const actionClass = 'mt-2 h-8 min-w-24 gap-2 rounded-lg'
  const updateLabel = t('settings.skills.remote.update')
  const formatVersion = (value?: string | null) =>
    value ? value.replace(/^(?!v)/i, 'v') : t('settings.skills.remote.unknownVersion')
  const info: CatalogDetailProps['fields'] = updateAvailable
    ? [
        [t('update.history.current'), formatVersion(installedVersion)],
        [t('workspace.skill_catalog.latest_version'), formatVersion(version)],
        ...fields
      ]
    : [[t('workspace.skill_catalog.version'), formatVersion(version)], ...fields]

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
        ) : updateAvailable && onInstall ? (
          <Button type="button" size="sm" className={actionClass} disabled={disabled || installing} onClick={onInstall}>
            {installing ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            {updateLabel}
          </Button>
        ) : (
          <Button
            size="sm"
            className={actionClass}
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
      {children}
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
  'installedVersion' | 'installed' | 'installing' | 'status' | 'onInstall' | 'onClose'
>) {
  const { t } = useTranslation()
  const marketFields = useMarketFields()
  return (
    <SkillCatalogDetailDialog
      name={skill.name}
      avatar={{ colorKey: skill.resourceId ?? skill.slug, name: skill.name, iconUrl: skill.iconUrl }}
      description={skill.description}
      version={actions.installed && !actions.onInstall ? (actions.installedVersion ?? null) : skill.version}
      fields={
        actions.onInstall
          ? marketFields({
              author: skill.author?.trim() || '雪浪云',
              industry: skill.categories?.map((item) => item.name).join(' · '),
              domain: skill.tags?.map((item) => item.name).join(' · '),
              updated: skill.updateTime,
              downloadCount: skill.downloadCount
            })
          : [
              [t('marketplace.categories'), skill.categories?.map((item) => item.name).join(' · ')],
              [t('library.config.basic.tags'), skill.tags?.map((item) => item.name).join(' · ')]
            ]
      }
      {...actions}
    />
  )
}
