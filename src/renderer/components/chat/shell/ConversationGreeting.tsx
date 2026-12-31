import { useChatBottomOverlayInset } from '@renderer/components/chat/layout/ChatViewportInsetContext'

export interface ConversationGreetingProps {
  title: string
}

export function ConversationGreeting({ title }: ConversationGreetingProps) {
  const inset = useChatBottomOverlayInset()

  return (
    <div
      data-testid="conversation-greeting"
      className="flex h-full w-full flex-col items-center justify-center gap-4 px-6 text-center"
      style={{ paddingBottom: inset?.contentBottomPadding ?? 0 }}>
      <h2 className="m-0 text-lg font-medium text-foreground">{title}</h2>
    </div>
  )
}

export default ConversationGreeting
