import { ChevronRight, FileArchive } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { DoctorPopup } from '@renderer/components/doctor'
const logger = loggerService.withContext('FeedbackDialog')

interface FeedbackDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  settingsLayout?: boolean
}

interface FeedbackOptionProps {
  description: string
  icon: ReactNode
  recommended?: boolean
  title: string
  onSelect: () => void | Promise<void>
}

function FeedbackOption({ description, icon, recommended, title, onSelect }: FeedbackOptionProps) {
  const { t } = useTranslation()
  return (
    <Item asChild size="sm" variant="outline" className="w-full cursor-pointer rounded-xl hover:bg-accent/50">
      <button type="button" onClick={() => void onSelect()}>
        <ItemMedia
          variant="icon"
          className="border-primary/20 bg-primary/10 text-primary [&_.lucide:not(.lucide-custom)]:text-current!">
          {icon}
        </ItemMedia>
        <ItemContent className="min-w-0 text-left">
          <ItemTitle>
            {title}
            {recommended && (
              <Badge className="border-primary/20 bg-primary/10 text-primary">
                {t('settings.about.feedback.recommended')}
              </Badge>
            )}
          </ItemTitle>
          <ItemDescription className="line-clamp-none">{description}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <ChevronRight className="size-4 text-muted-foreground" />
        </ItemActions>
      </button>
    </Item>
  )
}

export function FeedbackDialog({ open, onOpenChange }: FeedbackDialogProps) {
  const { t } = useTranslation()

  const selectOption = (action: () => void | Promise<void>) => {
    onOpenChange(false)
    window.setTimeout(() => {
      void Promise.resolve()
        .then(action)
        .catch((error) => logger.error('Failed to run deferred feedback action', error as Error))
    }, 0)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)]">
        <DialogHeader>
          <DialogTitle>{t('settings.about.feedback.dialog.title')}</DialogTitle>
        </DialogHeader>

        <ItemGroup className="min-h-0 gap-3 overflow-y-auto px-2">
          <FeedbackOption
            icon={<FileArchive className="size-5" />}
            title={t('settings.doctor.panels.export')}
            description={t('settings.doctor.panel_descriptions.export')}
            recommended
            onSelect={() =>
              selectOption(async () => {
                await DoctorPopup.show({ initialPanel: 'export' })
              })
            }
          />
        </ItemGroup>
      </DialogContent>
    </Dialog>
  )
}

export default FeedbackDialog
