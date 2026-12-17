import type { AgentEntity } from '@shared/data/api/schemas/agents'

/** MEA:task-mcp-selection Sessions without a task selection (e.g. automations) retain the agent's bindings. */
export function scopeAgentMcps(agent: AgentEntity | null, selectedIds?: readonly string[]) {
  if (!agent || selectedIds === undefined) return agent
  const selected = new Set(selectedIds)
  return { ...agent, mcps: (agent.mcps ?? []).filter((id) => selected.has(id)) }
}
