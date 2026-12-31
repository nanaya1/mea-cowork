import { createContext } from 'react'

import type { AgentFileNavigationRequest, AgentRightPaneActions } from './AgentRightPane'

// Keep the contexts shared with chat consumers stable when Fast Refresh replaces the pane.
export const AgentRightPaneActionsContext = createContext<AgentRightPaneActions | null>(null)
export const AgentFileNavigationContext = createContext<AgentFileNavigationRequest | null>(null)
