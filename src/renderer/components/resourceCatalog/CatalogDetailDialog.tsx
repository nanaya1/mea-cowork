import { ChevronDown, List } from 'lucide-react'
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Dialog, DialogContent, DialogTitle, ScrollArea } from '@cherrystudio/ui'

import { CatalogAvatar, type CatalogAvatarProps } from './CatalogCard'

export interface CatalogDetailProps {
  name: string
  avatar: CatalogAvatarProps
  description?: string | null
  fields: [string, string | null | undefined][]
  onClose: () => void
}

function CatalogDescription({ text }: { text: string }) {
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

export function CatalogDetailDialog({
  name,
  avatar,
  description,
  fields,
  actions,
  children,
  onClose
}: CatalogDetailProps & { actions: ReactNode; children?: ReactNode }) {
  const { t } = useTranslation()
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
            {actions}
          </div>
        </div>
        <ScrollArea className="min-h-0" contentProps={{ className: 'space-y-8 [overflow-wrap:anywhere]' }}>
          {description && <CatalogDescription text={description} />}
          <section>
            <h3 className="mb-4 flex items-center gap-2 font-semibold">
              <List className="size-4" />
              {t('workspace.skill_catalog.basic_info')}
            </h3>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3 rounded-xl bg-muted/60 px-5 py-4 text-[13px]">
              {fields.map(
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
          {children}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
