import type { ComponentPropsWithRef } from 'react'

import { useChatLayoutMode } from '@renderer/components/chat/layout/ChatLayoutModeContext'
import NarrowLayout from '@renderer/components/chat/layout/NarrowLayout'
import { usePreference } from '@renderer/data/hooks/usePreference'
import { cn } from '@renderer/utils/style'

export function ConfirmationLayout({
  children,
  className,
  ref
}: Pick<ComponentPropsWithRef<'div'>, 'children' | 'className' | 'ref'>) {
  const [narrowMode] = usePreference('chat.narrow_mode')
  const { sidePaddingPx, railGutterPx } = useChatLayoutMode()
  const padding = sidePaddingPx + railGutterPx

  return (
    <NarrowLayout
      narrowMode={narrowMode}
      withSidePadding
      ref={ref}
      data-composer-viewport-inset-target=""
      className={cn('pointer-events-auto z-2 flex flex-col pt-0 pb-4.5', className)}
      style={{ paddingLeft: padding, paddingRight: padding }}>
      {children}
    </NarrowLayout>
  )
}
