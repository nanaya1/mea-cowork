import type { SkillCatalogFacet } from '@shared/data/api/schemas/skillCatalog'

import { CatalogCardContent, catalogCardClass, type CatalogAvatarProps } from '../CatalogCard'
import { CatalogCardAction } from '../CatalogCardAction'
import { CatalogTags } from '../CatalogTags'

interface Props {
  avatar: CatalogAvatarProps
  description?: string | null
  tags?: SkillCatalogFacet[]
  version?: string
  status?: string
  updateAvailable?: boolean
  installed: boolean
  installedId?: string
  busy: boolean
  disabled?: boolean
  onOpen: () => void
  onInstall: () => void
  onRemove?: () => void
}

export function SkillCatalogCard({
  avatar,
  description,
  tags,
  version,
  status,
  updateAvailable,
  installed,
  installedId,
  busy,
  disabled,
  onOpen,
  onInstall,
  onRemove
}: Props) {
  return (
    <article className={catalogCardClass}>
      <button
        type="button"
        className="absolute inset-0 z-[1] cursor-pointer rounded-2xl focus-visible:outline-ring"
        aria-label={avatar.name}
        onClick={onOpen}
      />
      <CatalogCardContent
        avatar={avatar}
        description={description}
        metadata={
          tags?.length ? (
            <CatalogTags items={tags} />
          ) : version ? (
            <span className="mt-1 block truncate text-muted-foreground text-xs">v{version}</span>
          ) : null
        }
        actions={
          <CatalogCardAction
            updateAvailable={updateAvailable}
            installed={installed}
            target={installedId ? { skillId: installedId } : undefined}
            busy={busy}
            disabled={disabled}
            status={status}
            onInstall={onInstall}
            onRemove={onRemove}
          />
        }
      />
      {status && <p className="mt-2 text-muted-foreground text-xs">{status}</p>}
    </article>
  )
}
