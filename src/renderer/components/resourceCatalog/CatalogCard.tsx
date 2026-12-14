import { type ReactNode, useState } from 'react'

const palette = [
  { backgroundColor: '#e2e7ff', color: '#4564ff' },
  { backgroundColor: '#daf1e3', color: '#16a34a' },
  { backgroundColor: '#ffe7dc', color: '#fa662b' },
  { backgroundColor: '#d9f3eb', color: '#00a77c' },
  { backgroundColor: '#eee5ff', color: '#8855df' },
  { backgroundColor: '#fff1cd', color: '#b77500' },
  { backgroundColor: '#ffebf1', color: '#d94576' }
]
const paletteOffset = Math.floor(Math.random() * palette.length)

export function getCatalogInitial(name: string): string {
  return Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?'
}

export function getCatalogAvatarStyle(colorKey: string) {
  let hash = 0
  for (const character of colorKey) hash = (hash * 31 + character.codePointAt(0)!) >>> 0
  return palette[(hash + paletteOffset) % palette.length]
}

export interface CatalogAvatarProps {
  name: string
  colorKey: string
  iconUrl?: string | null
}

export function CatalogAvatar({ name, colorKey, iconUrl, detail }: CatalogAvatarProps & { detail?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  const image = iconUrl && iconUrl !== failedUrl ? iconUrl : null
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center overflow-hidden font-medium leading-none ${detail ? 'size-16 rounded-[14px] text-[34px]' : 'size-8 rounded-lg text-base'}`}
      style={getCatalogAvatarStyle(colorKey)}>
      {image ? (
        <img
          src={image}
          alt=""
          draggable={false}
          className="size-full object-contain"
          onError={() => setFailedUrl(image)}
        />
      ) : (
        getCatalogInitial(name)
      )}
    </span>
  )
}

// MEA: 3 列时卡片过宽，降低 2/3/4 列容器断点（约 280px/卡），4 列更早生效。
// 原断点注释保留，回滚即取消注释
// export const catalogGridClass =
//   'grid grid-cols-1 gap-4 @[620px]/catalog:grid-cols-2 @[960px]/catalog:grid-cols-3 @[1320px]/catalog:grid-cols-4'
export const catalogGridClass =
  'grid grid-cols-1 gap-4 @[560px]/catalog:grid-cols-2 @[840px]/catalog:grid-cols-3 @[1120px]/catalog:grid-cols-4'
export const catalogCardClass =
  'group relative min-w-0 rounded-2xl border border-border-subtle bg-card p-4 transition-shadow duration-150 hover:shadow-[0_4px_14px_rgb(15_23_42/0.09)] dark:hover:shadow-lg'
const descriptionClass = 'mt-3 line-clamp-2 min-h-11 text-[13px] text-muted-foreground leading-[22px]'

interface CatalogCardContentProps {
  avatar: CatalogAvatarProps
  description?: string | null
  metadata?: ReactNode
  actions: ReactNode
  status?: ReactNode
}

export function CatalogCardContent({ avatar, description, metadata, actions, status }: CatalogCardContentProps) {
  return (
    <>
      <div className="flex min-w-0 items-center gap-2.5">
        <CatalogAvatar {...avatar} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="truncate font-semibold text-[15px] leading-5" title={avatar.name}>
              {avatar.name}
            </h3>
            {status}
          </div>
          {metadata}
        </div>
        {actions}
      </div>
      <p className={descriptionClass}>{description}</p>
    </>
  )
}
