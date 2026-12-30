import React, { useCallback, useEffect, useState } from 'react'

import { EVENT_NAMES, EventEmitter } from '@renderer/services/EventService'

import type { PersonalMemoryDialogProps } from './PersonalMemoryDialog'

const PersonalMemoryDialog = React.lazy(() =>
  import('./PersonalMemoryDialog').then((module) => ({ default: module.PersonalMemoryDialog }))
)

export function openPersonalMemoryDialog(agentId?: string) {
  void EventEmitter.emit(EVENT_NAMES.OPEN_PERSONAL_MEMORY_DIALOG, { agentId })
}

export function PersonalMemoryDialogEventHost() {
  const [target, setTarget] = useState<Pick<PersonalMemoryDialogProps, 'agentId'> | null>(null)

  useEffect(
    () =>
      EventEmitter.on(EVENT_NAMES.OPEN_PERSONAL_MEMORY_DIALOG, (payload) =>
        setTarget(payload as Pick<PersonalMemoryDialogProps, 'agentId'>)
      ),
    []
  )

  const handleOpenChange = useCallback((open: boolean) => {
    if (!open) setTarget(null)
  }, [])

  if (!target) return null
  return (
    <React.Suspense fallback={null}>
      <PersonalMemoryDialog open agentId={target.agentId} onOpenChange={handleOpenChange} />
    </React.Suspense>
  )
}
