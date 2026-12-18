import { createContext } from 'react'

import { PRODUCT_DISPLAY_NAME } from '@renderer/utils/builtinDisplayName'
import { APP_NAME } from '@shared/utils/constants'

// Cross-session snapshots can refer to an agent other than the current author.
export const BuiltinAgentIdContext = createContext<string | undefined>(undefined)

export function getSnapshotAgentName(
  builtinId: string | undefined,
  agentId: string | undefined,
  name: string | undefined
) {
  return builtinId && agentId === builtinId && name === APP_NAME ? PRODUCT_DISPLAY_NAME : name
}
