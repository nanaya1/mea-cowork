import { BUILTIN_AGENT_ROLE } from '@shared/ai/builtinAgent'
import { DEFAULT_ASSISTANT_NAME } from '@shared/data/presets/defaultAssistant'
import { APP_NAME } from '@shared/utils/constants'

export const PRODUCT_DISPLAY_NAME = '智能体集成开发环境'

export function getAgentDisplayName(
  agent: { name?: string; configuration?: { builtin_role?: string } | null } | null | undefined
) {
  return agent?.configuration?.builtin_role === BUILTIN_AGENT_ROLE.ASSISTANT && agent.name === APP_NAME
    ? PRODUCT_DISPLAY_NAME
    : (agent?.name ?? '')
}

export function getAssistantDisplayName(assistant: { name: string; builtinRole?: string | null } | null | undefined) {
  return assistant?.builtinRole === 'assistant' && assistant.name === DEFAULT_ASSISTANT_NAME
    ? PRODUCT_DISPLAY_NAME
    : (assistant?.name ?? '')
}

export function getDisplayNameOverrides<T extends { id: string; name: string }>(
  items: readonly T[] | undefined,
  getName: (item: T) => string | undefined
) {
  const names = new Map<string, string>()
  for (const item of items ?? []) {
    const name = getName(item)
    if (name && name !== item.name) names.set(item.id, name)
  }
  return names
}
