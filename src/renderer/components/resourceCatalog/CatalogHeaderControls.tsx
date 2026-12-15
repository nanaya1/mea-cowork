import { ChevronDown, Plus } from 'lucide-react'
import { createContext, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'

import { ResourceCatalogSearchInput } from './ResourceCatalogSearchInput'

// 三级导航的垂直间距统一由 Tabs 控制，内容区无需额外的顶部内边距。
export const catalogTabsClass = 'flex min-h-0 flex-col gap-4'
export const catalogSecondaryListClass = 'h-10 shrink-0 justify-start gap-6 rounded-none bg-transparent p-0'
export const secondaryTabClassName =
  'h-10 flex-none rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1.5 font-medium text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent'

export const CatalogHeaderContext = createContext<HTMLElement | null>(null)

export function CatalogHeaderSearch(
  props: Pick<ComponentProps<typeof ResourceCatalogSearchInput>, 'value' | 'onValueChange' | 'aria-label'> & {
    placeholder?: string
  }
) {
  const { t } = useTranslation()
  return (
    <ResourceCatalogSearchInput
      {...props}
      placeholder={props.placeholder ?? t('library.toolbar.search_placeholder')}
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
