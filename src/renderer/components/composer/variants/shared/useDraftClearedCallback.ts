import { useCallback, useEffect, useEffectEvent, useState } from 'react'

export function useDraftClearedCallback(onDraftCleared?: () => void) {
  const [clearCount, setClearCount] = useState(0)
  const notify = useEffectEvent(() => onDraftCleared?.())

  // Let the editor and its draft cache finish syncing before the caller navigates away.
  useEffect(() => {
    if (clearCount > 0) notify()
  }, [clearCount])

  const shouldNotify = onDraftCleared !== undefined
  return useCallback(() => {
    if (shouldNotify) setClearCount((count) => count + 1)
  }, [shouldNotify])
}
