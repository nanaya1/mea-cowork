import { ChevronDown, Plus } from 'lucide-react'
import { createContext, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'

import { ResourceCatalogSearchInput } from './ResourceCatalogSearchInput'

export const CatalogHeaderContext = createContext<HTMLElement | null>(null)

export function CatalogHeaderSearch(
  props: Pick<ComponentProps<typeof ResourceCatalogSearchInput>, 'value' | 'onValueChange' | 'aria-label'>
) {
  const { t } = useTranslation()
  return (
    <ResourceCatalogSearchInput
      {...props}
      placeholder={t('library.toolbar.search_placeholder')}
      className="w-64 max-w-[32vw] max-lg:w-40"
    />
  )
}

export function CatalogAddButton({ children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button type="button" size="sm" className="h-8 shrink-0" {...props}>
      <Plus className="size-3.5" />
      <span className="max-lg:sr-only">{children}</span>
      {props['aria-haspopup'] !== 'dialog' && <ChevronDown className="size-3.5 max-lg:hidden" />}
    </Button>
  )
}
