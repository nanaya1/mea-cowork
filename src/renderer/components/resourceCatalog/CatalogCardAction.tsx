import { Check, Download, LoaderCircle, MessageSquareMore, Plus, RefreshCw, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Tooltip } from '@cherrystudio/ui'
import { openRoute } from '@renderer/services/mainWindowNavigation'

export function CatalogDownloadButton({
  label,
  onClick,
  busy,
  disabled,
  children
}: {
  label: string
  onClick: () => void
  busy?: boolean
  disabled?: boolean
  children?: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="size-7 text-muted-foreground"
      aria-label={label}
      disabled={busy || disabled}
      onClick={onClick}>
      {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : (children ?? <Download className="size-3.5" />)}
    </Button>
  )
}

export function CatalogTryButton({ target, busy = false }: { target: CatalogTarget; busy?: boolean }) {
  const { t } = useTranslation()
  const label = t('library.skill_detail.try')
  return (
    <Tooltip placement="top" asChild content={label}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        className="relative z-10 text-muted-foreground hover:bg-accent hover:text-primary"
        disabled={busy}
        onClick={() => openRoute('/app/new-task', { mode: 'agent', ...target })}>
        {busy ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <MessageSquareMore className="size-4" strokeWidth={2} />
        )}
      </Button>
    </Tooltip>
  )
}

type CatalogTarget = { skillId: string } | { mcpServerId: string }

interface CatalogActionProps {
  installed: boolean
  target?: CatalogTarget
  busy: boolean
  disabled?: boolean
  status?: string
  updateAvailable?: boolean
  installLabel?: string
  installedLabel?: string
  onInstall: () => void
  onRemove?: () => void
}

export function CatalogCardAction({
  installed: isInstalled,
  updateAvailable,
  target,
  busy,
  disabled,
  status,
  installLabel,
  installedLabel,
  onInstall,
  onRemove
}: CatalogActionProps) {
  const { t } = useTranslation()
  const installed = isInstalled && !updateAvailable
  const label = onRemove
    ? t('library.org_skill.remove')
    : installed
      ? (installedLabel ?? t('library.org_skill.installed'))
      : busy
        ? t('library.org_skill.installing')
        : updateAvailable
          ? t('settings.skills.remote.update')
          : (installLabel ?? t('library.org_skill.install'))
  const Icon = onRemove ? Trash2 : installed ? Check : updateAvailable ? RefreshCw : Plus

  return installed && target && !onRemove ? (
    <div className="self-start">
      <CatalogTryButton target={target} busy={busy} />
    </div>
  ) : (
    <Tooltip placement="top" asChild content={onRemove ? status : label}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        className="relative z-10 m-0.5 size-5 shrink-0 self-start rounded bg-muted after:absolute after:-inset-1 hover:bg-accent"
        disabled={busy || (!onRemove && (installed || disabled))}
        onClick={onRemove ?? onInstall}>
        {busy ? <LoaderCircle className="size-3 animate-spin" /> : <Icon className="size-3.5" strokeWidth={2.5} />}
      </Button>
    </Tooltip>
  )
}
