import { ArrowUpRight } from 'lucide-react'
import type { FC } from 'react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { ScrollArea } from '@cherrystudio/ui'
import { catalogPreviewCardClass, getCatalogInitial } from '@renderer/components/resourceCatalog/CatalogCard'
import { cn } from '@renderer/utils/style'

/**
 * One toolbox entry: a Xuelang product opened in the user's default browser
 * via `shell.openExternal`.
 */
interface ToolboxProduct {
  id: string
  /** Explicit i18n keys — template literals in t() are banned by the i18n lint rule. */
  nameKey: string
  taglineKey: string
  descriptionKey: string
  url?: string
  /** Icon block tint — cycled from the semantic feedback/chart families, no raw hex. */
  toneClass: string
}

const PRODUCTS: ToolboxProduct[] = [
  {
    id: 'hufu',
    nameKey: 'workspace.toolbox.products.hufu.name',
    taglineKey: 'workspace.toolbox.products.hufu.tagline',
    descriptionKey: 'workspace.toolbox.products.hufu.description',
    url: 'http://osdev.xuelangyun.com:30080',
    toneClass: 'bg-chart-1/15 text-chart-1'
  },
  {
    id: 'gonggong',
    nameKey: 'workspace.toolbox.products.gonggong.name',
    taglineKey: 'workspace.toolbox.products.gonggong.tagline',
    descriptionKey: 'workspace.toolbox.products.gonggong.description',
    url: 'http://osdev.xuelangyun.com:30080',
    toneClass: 'bg-info-subtle text-info-subtle-foreground'
  },
  {
    id: 'suanpan',
    nameKey: 'workspace.toolbox.products.suanpan.name',
    taglineKey: 'workspace.toolbox.products.suanpan.tagline',
    descriptionKey: 'workspace.toolbox.products.suanpan.description',
    url: 'http://osdev.xuelangyun.com:30080',
    toneClass: 'bg-success-subtle text-success-subtle-foreground'
  },
  {
    id: 'ontology',
    nameKey: 'workspace.toolbox.products.ontology.name',
    taglineKey: 'workspace.toolbox.products.ontology.tagline',
    descriptionKey: 'workspace.toolbox.products.ontology.description',
    url: 'http://121.36.244.169:30009/?open_in_browser=true#/auth/login',
    toneClass: 'bg-warning-subtle text-warning-subtle-foreground'
  },
  {
    id: 'mdo',
    nameKey: 'workspace.toolbox.products.mdo.name',
    taglineKey: 'workspace.toolbox.products.mdo.tagline',
    descriptionKey: 'workspace.toolbox.products.mdo.description',
    url: 'http://mdo.xuelangyun.com/',
    toneClass: 'bg-chart-2/15 text-chart-2'
  },
  {
    id: 'metam',
    nameKey: 'workspace.toolbox.products.metam.name',
    taglineKey: 'workspace.toolbox.products.metam.tagline',
    descriptionKey: 'workspace.toolbox.products.metam.description',
    url: 'http://metam.xuelangyun.com/',
    toneClass: 'bg-info-subtle text-info-subtle-foreground'
  },
  {
    id: 'rto',
    nameKey: 'workspace.toolbox.products.rto.name',
    taglineKey: 'workspace.toolbox.products.rto.tagline',
    descriptionKey: 'workspace.toolbox.products.rto.description',
    url: 'http://rto.xuelangyun.com',
    toneClass: 'bg-success-subtle text-success-subtle-foreground'
  },
  {
    id: 'aiops',
    nameKey: 'workspace.toolbox.products.aiops.name',
    taglineKey: 'workspace.toolbox.products.aiops.tagline',
    descriptionKey: 'workspace.toolbox.products.aiops.description',
    url: 'https://mro.xuelangyun.com/',
    toneClass: 'bg-warning-subtle text-warning-subtle-foreground'
  }
]

const ToolboxPage: FC = () => {
  const { t } = useTranslation()

  const openProduct = useCallback((product: ToolboxProduct) => {
    if (!product.url) return
    void window.api.shell.openExternal(product.url)
  }, [])

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 px-6 pt-7 pb-5">
          <h2 className="font-semibold text-xl">{t('workspace.toolbox.title')}</h2>
          <p className="mt-1.5 text-muted-foreground text-sm leading-6">{t('workspace.toolbox.subtitle')}</p>
        </div>

        <ScrollArea className="min-h-0 flex-1" contentProps={{ className: '@container/toolbox px-6' }}>
          <div
            className="grid @[1120px]/toolbox:grid-cols-4 @[560px]/toolbox:grid-cols-2 @[840px]/toolbox:grid-cols-3 grid-cols-1 gap-3"
            role="list">
            {PRODUCTS.map((product) => {
              const name = t(product.nameKey)
              const tagline = t(product.taglineKey)

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={!product.url}
                  onClick={() => openProduct(product)}
                  className={cn(
                    catalogPreviewCardClass,
                    'cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-70 disabled:hover:border-border disabled:hover:bg-background'
                  )}>
                  <span className="flex w-full min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-lg font-medium',
                        product.toneClass
                      )}>
                      {getCatalogInitial(name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('flex min-w-0 items-center gap-1.5', product.url && 'pe-6')}>
                        <span className="truncate font-semibold text-sm leading-5" title={name}>
                          {name}
                        </span>
                        {!product.url && (
                          <span className="shrink-0 rounded-md bg-background-subtle px-2 py-1 text-[10px] text-foreground-tertiary">
                            {t('agent.channels.comingSoon')}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block truncate text-muted-foreground text-xs leading-4" title={tagline}>
                        {tagline}
                      </span>
                    </span>
                  </span>
                  {product.url && (
                    <ArrowUpRight
                      size={15}
                      aria-hidden
                      className="pointer-events-none absolute end-4 top-4 text-foreground-tertiary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    />
                  )}
                  <span className="mt-3 line-clamp-2 min-h-10 text-muted-foreground text-xs leading-5">
                    {t(product.descriptionKey)}
                  </span>
                </button>
              )
            })}
          </div>
        </ScrollArea>
      </main>
    </div>
  )
}

export default ToolboxPage
