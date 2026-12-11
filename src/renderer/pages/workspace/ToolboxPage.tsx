import { ArrowUpRight, ChevronDown, ChevronUp } from 'lucide-react'
import type { FC } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, ScrollArea, Tooltip } from '@cherrystudio/ui'
import aiopsCover from '@renderer/assets/images/toolbox/aiops.jpg'
import gonggongCover from '@renderer/assets/images/toolbox/gonggong.jpg'
import hufuCover from '@renderer/assets/images/toolbox/hufu.jpg'
import mdoCover from '@renderer/assets/images/toolbox/mdo.jpg'
import meoCover from '@renderer/assets/images/toolbox/meo.jpg'
import metamCover from '@renderer/assets/images/toolbox/metam.jpg'
import metavCover from '@renderer/assets/images/toolbox/metav.jpg'
import ontologyCover from '@renderer/assets/images/toolbox/ontology.jpg'
import rtoCover from '@renderer/assets/images/toolbox/rto.png'
import suanpanCover from '@renderer/assets/images/toolbox/suanpan.jpg'
import { useMiniAppPopup } from '@renderer/hooks/useMiniAppPopup'
import { cn } from '@renderer/utils/style'

/** A Xuelang product opened as a transient site mini app, with an external browser fallback. */
interface ToolboxProduct {
  id: string
  /** Explicit i18n keys — template literals in t() are banned by the i18n lint rule. */
  nameKey: string
  taglineKey: string
  descriptionKey: string
  cover?: string
  url?: string
  /** Icon block tint — cycled from the semantic feedback/chart families, no raw hex. */
  toneClass: string
}

const PRODUCTS: ToolboxProduct[] = [
  {
    id: 'hufu',
    cover: hufuCover,
    nameKey: 'workspace.toolbox.products.hufu.name',
    taglineKey: 'workspace.toolbox.products.hufu.tagline',
    descriptionKey: 'workspace.toolbox.products.hufu.description',
    // 保留旧入口，按产品分别配置新地址。
    // url: 'http://osdev.xuelangyun.com:30080',
    url: 'https://xlos.xuelangyun.com/web/hufu/0',
    toneClass: 'bg-chart-1/15 text-chart-1'
  },
  {
    id: 'gonggong',
    cover: gonggongCover,
    nameKey: 'workspace.toolbox.products.gonggong.name',
    taglineKey: 'workspace.toolbox.products.gonggong.tagline',
    descriptionKey: 'workspace.toolbox.products.gonggong.description',
    // 保留旧入口，按产品分别配置新地址。
    // url: 'http://osdev.xuelangyun.com:30080',
    url: 'https://xlos.xuelangyun.com/web/gonggong/0',
    toneClass: 'bg-info-subtle text-info-subtle-foreground'
  },
  {
    id: 'suanpan',
    cover: suanpanCover,
    nameKey: 'workspace.toolbox.products.suanpan.name',
    taglineKey: 'workspace.toolbox.products.suanpan.tagline',
    descriptionKey: 'workspace.toolbox.products.suanpan.description',
    // 保留旧入口，按产品分别配置新地址。
    // url: 'http://osdev.xuelangyun.com:30080',
    url: 'https://xlos.xuelangyun.com/web/service/predict',
    toneClass: 'bg-success-subtle text-success-subtle-foreground'
  },
  {
    id: 'ontology',
    cover: ontologyCover,
    nameKey: 'workspace.toolbox.products.ontology.name',
    taglineKey: 'workspace.toolbox.products.ontology.tagline',
    descriptionKey: 'workspace.toolbox.products.ontology.description',
    url: 'http://121.36.244.169:30009/?open_in_browser=true#/auth/login',
    toneClass: 'bg-warning-subtle text-warning-subtle-foreground'
  },
  {
    id: 'mdo',
    cover: mdoCover,
    nameKey: 'workspace.toolbox.products.mdo.name',
    taglineKey: 'workspace.toolbox.products.mdo.tagline',
    descriptionKey: 'workspace.toolbox.products.mdo.description',
    url: 'http://mdo.xuelangyun.com/',
    toneClass: 'bg-chart-2/15 text-chart-2'
  },
  {
    id: 'metam',
    cover: metamCover,
    nameKey: 'workspace.toolbox.products.metam.name',
    taglineKey: 'workspace.toolbox.products.metam.tagline',
    descriptionKey: 'workspace.toolbox.products.metam.description',
    url: 'http://metam.xuelangyun.com/',
    toneClass: 'bg-info-subtle text-info-subtle-foreground'
  },
  {
    id: 'rto',
    cover: rtoCover,
    nameKey: 'workspace.toolbox.products.rto.name',
    taglineKey: 'workspace.toolbox.products.rto.tagline',
    descriptionKey: 'workspace.toolbox.products.rto.description',
    url: 'http://rto.xuelangyun.com',
    toneClass: 'bg-success-subtle text-success-subtle-foreground'
  },
  {
    id: 'aiops',
    cover: aiopsCover,
    nameKey: 'workspace.toolbox.products.aiops.name',
    taglineKey: 'workspace.toolbox.products.aiops.tagline',
    descriptionKey: 'workspace.toolbox.products.aiops.description',
    url: 'https://mro.xuelangyun.com/',
    toneClass: 'bg-warning-subtle text-warning-subtle-foreground'
  },
  {
    id: 'metav',
    cover: metavCover,
    nameKey: 'workspace.toolbox.products.metav.name',
    taglineKey: 'workspace.toolbox.products.metav.tagline',
    descriptionKey: 'workspace.toolbox.products.metav.description',
    url: 'https://metav.xuelangyun.com/metaV/',
    toneClass: 'bg-chart-1/15 text-chart-1'
  },
  {
    id: 'meo',
    cover: meoCover,
    nameKey: 'workspace.toolbox.products.meo.name',
    taglineKey: 'workspace.toolbox.products.meo.tagline',
    descriptionKey: 'workspace.toolbox.products.meo.description',
    url: 'http://osdev.xuelangyun.com:30080/ggc/meo-agent/',
    toneClass: 'bg-info-subtle text-info-subtle-foreground'
  }
]

const ProductCover: FC<{ product: ToolboxProduct }> = ({ product }) =>
  product.cover ? (
    <div
      aria-hidden
      className="aspect-video w-full shrink-0 overflow-hidden border-border-subtle border-b bg-background-subtle">
      <img src={product.cover} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
    </div>
  ) : (
    <div
      aria-hidden
      className="aspect-video w-full shrink-0 overflow-hidden border-border-subtle border-b bg-background-subtle px-2.5 pt-3">
      <svg viewBox="0 0 260 150" className="h-full w-full fill-none text-border-strong">
        <rect x="12" y="12" width="236" height="132" rx="6" className="fill-card" stroke="currentColor" />
        <path d="M12 31H248M32 31V144M40 22H93M21 45H26M21 56H26M21 67H26" stroke="currentColor" />
        <g className={product.toneClass} stroke="currentColor" strokeWidth="1.5">
          {product.id === 'hufu' ? (
            <>
              {[60, 132, 204].map((x) => (
                <g key={x}>
                  <ellipse cx={x} cy="55" rx="20" ry="8" />
                  <path d={`M${x - 20} 55v32c0 11 40 11 40 0V55m-40 16c0 11 40 11 40 0`} />
                </g>
              ))}
              <path d="M60 104v13h144v-13M132 104v13" />
            </>
          ) : ['gonggong', 'suanpan', 'ontology'].includes(product.id) ? (
            <>
              <path d="M86 62H132V100H195M132 62H195M132 100V126H86" />
              {[
                [48, 48],
                [112, 86],
                [180, 48],
                [180, 86],
                [48, 112]
              ].map(([x, y]) => (
                <rect key={`${x}-${y}`} x={x} y={y} width="36" height="24" rx="4" className="fill-card" />
              ))}
            </>
          ) : product.id === 'metam' ? (
            <>
              <path d="M48 107L118 66L218 111L148 147Z" />
              {[
                [68, 85],
                [111, 61],
                [153, 87]
              ].map(([x, y]) => (
                <path
                  key={x}
                  d={`M${x} ${y}l24 -14l25 14v29l-24 14l-25 -14Zm0 0l25 14l24 -14m-24 14v29`}
                  className="fill-card"
                />
              ))}
            </>
          ) : (
            <>
              <path
                d="M49 66H214M49 90H214M49 114H214M74 48V130M108 48V130M142 48V130M176 48V130"
                className="text-border-subtle"
              />
              <path d="M49 114L75 99L99 107L126 74L151 85L179 57L214 67" strokeWidth="2.5" />
              <path d="M49 99L75 106L99 85L126 93L151 72L179 88L214 79" className="text-border-strong" />
            </>
          )}
        </g>
      </svg>
    </div>
  )

const ProductCard: FC<{ product: ToolboxProduct }> = ({ product }) => {
  const { t } = useTranslation()
  const { openSmartMiniApp } = useMiniAppPopup()
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  const descriptionRef = useRef<HTMLParagraphElement>(null)
  const description = t(product.descriptionKey)
  const nameId = `toolbox-${product.id}-name`
  const descriptionId = `toolbox-${product.id}-description`

  useEffect(() => {
    const element = descriptionRef.current
    if (!element || expanded) return
    // MEA:toolbox-product-cards Keep expansion available only when the two-line preview clips text.
    const measure = () => setOverflowing(element.scrollHeight > element.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [description, expanded])

  return (
    <article
      aria-labelledby={nameId}
      className="flex min-w-0 flex-col overflow-hidden rounded-md border border-border-subtle bg-card text-card-foreground transition-colors hover:border-border-strong focus-within:border-ring">
      <ProductCover product={product} />
      <div className="flex flex-1 flex-col px-4 pt-3 pb-2">
        <div className="flex min-h-13.5 items-start gap-2.5">
          <span
            aria-hidden
            className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground font-medium text-xs">
            {t(product.nameKey).slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <h3 id={nameId} className="break-words font-medium text-sm leading-5">
              {t(product.nameKey)}
            </h3>
            <p className="mt-0.5 text-muted-foreground text-xs leading-4">{t(product.taglineKey)}</p>
          </div>
        </div>
        <p
          ref={descriptionRef}
          id={descriptionId}
          className={cn('mt-2 min-h-11 text-card-foreground text-[13px] leading-5.5', !expanded && 'line-clamp-2')}>
          {description}
        </p>
        <div className="flex h-6.5 items-center">
          {overflowing && (
            <Button
              variant="ghost"
              size="sm"
              className="px-0 text-muted-foreground"
              aria-expanded={expanded}
              aria-controls={descriptionId}
              onClick={() => setExpanded(!expanded)}>
              {expanded ? t('common.collapse') : t('common.expand')}
              {expanded ? <ChevronUp aria-hidden className="size-3" /> : <ChevronDown aria-hidden className="size-3" />}
            </Button>
          )}
        </div>
      </div>
      <footer className="mx-4 flex flex-wrap items-center justify-end gap-2 border-border-subtle border-t py-2">
        <Tooltip content={t('webview.navigation.open_external')}>
          <Button
            variant="outline"
            size="icon-sm"
            className="size-7.5 rounded text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t('webview.navigation.open_external')}
            disabled={!product.url}
            onClick={() => {
              if (product.url) void window.api.shell.openExternal(product.url)
            }}>
            <ArrowUpRight aria-hidden className="size-3.5" />
          </Button>
        </Tooltip>
        <Button
          variant="outline"
          size="sm"
          className="min-h-7.5 rounded border-info bg-info-subtle px-3 text-info-subtle-foreground hover:bg-info-subtle focus-visible:ring-2 focus-visible:ring-ring"
          disabled={!product.url}
          aria-label={`${t('common.open')} ${t(product.nameKey)}`}
          onClick={() => {
            if (product.url)
              openSmartMiniApp({ appId: `toolbox-${product.id}`, name: t(product.nameKey), url: product.url })
          }}>
          {product.url ? t('workspace.toolbox.open_app') : t('agent.channels.comingSoon')}
        </Button>
      </footer>
    </article>
  )
}

const ToolboxPage: FC = () => {
  const { t } = useTranslation()

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 px-6 pt-4 pb-3">
          <div className="mx-auto max-w-466">
            <h2 className="font-semibold text-xl">{t('workspace.toolbox.title')}</h2>
            <p className="mt-1.5 text-muted-foreground text-sm leading-6">{t('workspace.toolbox.subtitle')}</p>
          </div>
        </div>

        <ScrollArea className="@container/toolbox min-h-0 flex-1" contentProps={{ className: 'px-6 pb-6' }}>
          <div className="mx-auto grid max-w-466 grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] items-start gap-4">
            {PRODUCTS.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </ScrollArea>
      </main>
    </div>
  )
}

export default ToolboxPage
