import { ArrowUpRight, ChevronDown, ChevronUp } from 'lucide-react'
import type { FC } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSWRConfig } from 'swr'

import { Button, ScrollArea, Tooltip } from '@cherrystudio/ui'
import { useMiniAppPopup } from '@renderer/hooks/useMiniAppPopup'
import { useToolbox } from '@renderer/hooks/useToolbox'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { cn } from '@renderer/utils/style'
import type { ToolboxItem } from '@shared/ipc/schemas/enterprise'

const tones: Record<string, string> = {
  hufu: 'bg-chart-1/15 text-chart-1',
  metav: 'bg-chart-1/15 text-chart-1',
  suanpan: 'bg-success-subtle text-success-subtle-foreground',
  ontology: 'bg-warning-subtle text-warning-subtle-foreground',
  aiops: 'bg-warning-subtle text-warning-subtle-foreground',
  mdo: 'bg-chart-2/15 text-chart-2',
  rto: 'bg-success-subtle text-success-subtle-foreground'
}
type CardProps = { product: ToolboxItem; scope: string }

const ProductCover: FC<CardProps> = ({ product, scope }) => {
  const [cover, setCover] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    setCover(null)
    if (product.coverPath)
      void ipcApi
        .request('enterprise.toolbox.cover', { scope, code: product.code })
        .then((value) => {
          if (active) setCover(value)
        })
        .catch(() => undefined)
    return () => {
      active = false
    }
  }, [scope, product.code, product.coverPath])
  return cover ? (
    <div
      aria-hidden
      className="aspect-video w-full shrink-0 overflow-hidden border-border-subtle border-b bg-background-subtle">
      <img
        src={cover}
        onError={() => setCover(null)}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-contain"
      />
    </div>
  ) : (
    <div
      aria-hidden
      className="aspect-video w-full shrink-0 overflow-hidden border-border-subtle border-b bg-background-subtle px-2.5 pt-3">
      <svg viewBox="0 0 260 150" className="h-full w-full fill-none text-border-strong">
        <rect x="12" y="12" width="236" height="132" rx="6" className="fill-card" stroke="currentColor" />
        <path d="M12 31H248M32 31V144M40 22H93M21 45H26M21 56H26M21 67H26" stroke="currentColor" />
        <g
          className={
            Object.hasOwn(tones, product.code) ? tones[product.code] : 'bg-info-subtle text-info-subtle-foreground'
          }
          stroke="currentColor"
          strokeWidth="1.5">
          {product.code === 'hufu' ? (
            <>
              {[60, 132, 204].map((x) => (
                <g key={x}>
                  <ellipse cx={x} cy="55" rx="20" ry="8" />
                  <path d={`M${x - 20} 55v32c0 11 40 11 40 0V55m-40 16c0 11 40 11 40 0`} />
                </g>
              ))}
              <path d="M60 104v13h144v-13M132 104v13" />
            </>
          ) : ['gonggong', 'suanpan', 'ontology'].includes(product.code) ? (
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
          ) : product.code === 'metam' ? (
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
}

const ProductCard: FC<CardProps> = ({ product, scope }) => {
  const { t } = useTranslation()
  const { openSmartMiniApp } = useMiniAppPopup()
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  const descriptionRef = useRef<HTMLParagraphElement>(null)
  const description = product.description ?? ''
  const { mutate } = useSWRConfig()
  const [opening, setOpening] = useState(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  async function open(external: boolean) {
    setOpening(true)
    try {
      const target = await ipcApi.request('enterprise.toolbox.launch', { scope, code: product.code, external })
      if (target && active.current) openSmartMiniApp({ appId: 'toolbox-' + product.code, ...target })
    } catch {
      if (active.current) {
        toast.error(t('common.error'))
        void mutate('enterprise.toolbox.list')
      }
    } finally {
      setOpening(false)
    }
  }
  const nameId = `toolbox-${product.code}-name`
  const descriptionId = `toolbox-${product.code}-description`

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
      <ProductCover scope={scope} product={product} />
      <div className="flex flex-1 flex-col px-4 pt-3 pb-2">
        <div className="flex min-h-13.5 items-start gap-2.5">
          <span
            aria-hidden
            className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground font-medium text-xs">
            {product.name.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <h3 id={nameId} className="break-words font-medium text-sm leading-5">
              {product.name}
            </h3>
            <p className="mt-0.5 text-muted-foreground text-xs leading-4">{product.tagline}</p>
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
            disabled={opening}
            onClick={() => void open(true)}>
            <ArrowUpRight aria-hidden className="size-3.5" />
          </Button>
        </Tooltip>
        <Button
          variant="outline"
          size="sm"
          className="min-h-7.5 rounded border-info bg-info-subtle px-3 text-info-subtle-foreground hover:bg-info-subtle focus-visible:ring-2 focus-visible:ring-ring"
          disabled={opening}
          aria-label={`${t('common.open')} ${product.name}`}
          onClick={() => void open(false)}>
          {t('workspace.toolbox.open_app')}
        </Button>
      </footer>
    </article>
  )
}

const ToolboxPage: FC = () => {
  const { data, error, mutate } = useToolbox()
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
            {error && (
              <Button variant="outline" onClick={() => void mutate()}>
                {t('common.retry')}
              </Button>
            )}
            {!error && !data && <p>{t('common.loading')}</p>}
            {!error && data?.items.length === 0 && <p>{t('common.no_results')}</p>}
            {!error &&
              data?.items.map((product) => (
                <ProductCard key={data.scope + ':' + product.code} scope={data.scope} product={product} />
              ))}
          </div>
        </ScrollArea>
      </main>
    </div>
  )
}

export default ToolboxPage
