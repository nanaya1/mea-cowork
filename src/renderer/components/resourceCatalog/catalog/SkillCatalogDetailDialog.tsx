import { Check, ChevronDown, Download, FileText, List, LoaderCircle } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Dialog, DialogContent, DialogTitle, ScrollArea } from '@cherrystudio/ui'
import { AppMarkdown } from '@renderer/components/markdown'
import type { OrgSkillItem } from '@renderer/hooks/useOrgSkills'

import { CatalogAvatar, type CatalogAvatarProps } from '../CatalogCard'

interface SkillCatalogDetailProps {
  name: string
  avatar: CatalogAvatarProps
  description?: string | null
  version: string | null
  fields: [string, string | null | undefined][]
  guide?: string | null
  loading?: boolean
  onRetry?: () => void
  installed: boolean
  installing: boolean
  disabled?: boolean
  status?: string
  onInstall?: () => void
  onClose: () => void
}

function SkillDescription({ text }: { text: string }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflow, setOverflow] = useState(false)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node || expanded) return
    const measure = () => setOverflow(node.scrollHeight > node.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [text, expanded])

  return (
    <div>
      <p
        ref={ref}
        className={expanded ? 'whitespace-pre-wrap leading-6' : 'line-clamp-2 whitespace-pre-wrap leading-6'}>
        {text}
      </p>
      {overflow && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1 h-6 gap-1 px-0 text-muted-foreground"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          {expanded ? t('chat.input.collapse') : t('common.expand')}
          <ChevronDown className={expanded ? 'size-3.5 rotate-180' : 'size-3.5'} />
        </Button>
      )}
    </div>
  )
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
  const info = [[t('workspace.skill_catalog.version'), versionLabel], ...fields]

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="xl"
        closeLabel={t('common.close')}
        aria-describedby={undefined}
        className="flex max-h-[90vh] flex-col gap-5 overflow-hidden rounded-2xl p-6 text-sm sm:max-w-[640px]">
        <div className="flex shrink-0 items-center gap-4 pr-7">
          <CatalogAvatar {...avatar} detail />
          <div className="min-w-0">
            <DialogTitle className="line-clamp-2 text-xl leading-7 [overflow-wrap:anywhere]" title={name}>
              {name}
            </DialogTitle>
            {status ? (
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
            )}
          </div>
        </div>
        <ScrollArea className="min-h-0" contentProps={{ className: 'space-y-8 [overflow-wrap:anywhere]' }}>
          {description && <SkillDescription text={description} />}
          <section>
            <h3 className="mb-4 flex items-center gap-2 font-semibold">
              <List className="size-4" />
              {t('workspace.skill_catalog.basic_info')}
            </h3>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3 rounded-xl bg-muted/60 px-5 py-4 text-[13px]">
              {info.map(
                ([label, value]) =>
                  value && (
                    <div key={label} className="flex min-w-0 items-baseline gap-3">
                      <dt className="shrink-0 text-muted-foreground">{label}</dt>
                      <dd className="min-w-0 font-medium">{value}</dd>
                    </div>
                  )
              )}
            </dl>
          </section>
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
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => setOriginal(!original)}>
                  {original ? t('common.preview') : t('library.skill_detail.show_original')}
                </Button>
              </div>
              <div className="overflow-x-auto rounded-2xl bg-muted/60 p-5 text-[13px] leading-relaxed">
                {original ? <pre className="whitespace-pre-wrap">{guide}</pre> : <AppMarkdown>{guide}</AppMarkdown>}
              </div>
            </section>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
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
