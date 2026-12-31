import { type ReactNode, useState } from 'react'

import { cn } from '@renderer/utils/style'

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
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden font-medium leading-none',
        detail ? 'size-16 rounded-[14px] text-[34px]' : 'size-8 rounded-lg text-base'
      )}
      style={image && !detail ? undefined : getCatalogAvatarStyle(colorKey)}>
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
// export const catalogGridClass =
//   'grid grid-cols-1 gap-4 @[560px]/catalog:grid-cols-2 @[840px]/catalog:grid-cols-3 @[1120px]/catalog:grid-cols-4'
// [enterprise] 技能·连接器页卡片网格的唯一事实源（单一静态类常量，Tailwind 扫描器要求完整字符串，
// 不可改为模板拼接）。引用方：OrgSkillCatalogView / SkillHubCatalogView / SkillCatalogView /
// McpServersList(catalog 变体)。断点为容器查询（@container/catalog），与上方常量配套使用。
// MEA: 2026-12-15 经用户确认，对齐 WorkBuddy 专家面板观感：改用 auto-fill 连续自适应，
// 卡片最小 288px、列数随容器宽度连续增加、不再封顶 4 列（放弃旧「4 列封顶」走查口径）。
// 1 列无需显式声明：容器 <288px 时 auto-fill 自然只有 1 轨。窄容器兜底见各视图外层 min-w-0。
export const CATALOG_GRID_MIN_CARD_WIDTH = 288
export const CATALOG_GRID_GAP = 16
export const CATALOG_GRID_BREAKPOINTS = { two: 560, three: 840, four: 1120 } as const
export const catalogGridClass = 'grid gap-4 grid-cols-[repeat(auto-fill,minmax(288px,1fr))]'
export const catalogCardClass =
  'group relative min-w-0 rounded-2xl border border-border bg-card p-4 transition-shadow duration-150 hover:shadow-[0_4px_14px_rgb(15_23_42/0.09)] dark:hover:shadow-lg'
export const catalogPreviewCardClass =
  'group relative flex min-w-0 flex-col rounded-lg border bg-background p-4 transition-colors duration-150 focus-within:border-border-strong hover:border-border-strong hover:bg-accent/30'
export const catalogPreviewGridClass = 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'
const descriptionClass = 'mt-3 line-clamp-2 min-h-11 text-[13px] text-muted-foreground leading-[22px]'

interface CatalogCardContentProps {
  avatar: CatalogAvatarProps
  description?: string | null
  metadata?: ReactNode
  actions: ReactNode
  status?: ReactNode
}

export function CatalogCardContent({
  avatar,
  description,
  metadata,
  actions,
  status,
  discovery
}: CatalogCardContentProps & { discovery?: boolean }) {
  return (
    <>
      <div className="flex min-w-0 items-center gap-2.5">
        <CatalogAvatar {...avatar} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3
              className={cn('truncate font-semibold leading-5', discovery ? 'text-sm' : 'text-[15px]')}
              title={avatar.name}>
              {avatar.name}
            </h3>
            {status}
          </div>
          {metadata}
        </div>
        {actions}
      </div>
      <p
        className={discovery ? 'mt-3 line-clamp-2 min-h-10 text-muted-foreground text-xs leading-5' : descriptionClass}>
        {description}
      </p>
    </>
  )
}

export function CatalogPreviewCard({ onOpen, actions, ...content }: CatalogCardContentProps & { onOpen: () => void }) {
  return (
    <article className={catalogPreviewCardClass}>
      <button
        type="button"
        aria-label={content.avatar.name}
        onClick={onOpen}
        className="absolute inset-0 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
      />
      <CatalogCardContent
        {...content}
        discovery
        actions={
          <div className="pointer-events-none relative z-10 shrink-0 [&_button]:pointer-events-auto">{actions}</div>
        }
      />
    </article>
  )
}
