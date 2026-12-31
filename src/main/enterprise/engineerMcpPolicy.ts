import { EventEmitter } from 'node:events'

import type { EngineerTool } from '@shared/data/types/officialEngineer'

const approved = new Map<string, { allow: ReadonlySet<string>; assertCurrent: () => void }>()
const approvedByAgent = new Map<string, Set<string>>()
const policyChanges = new EventEmitter().setMaxListeners(0)

export function setEngineerMcpPolicy(
  serverId: string,
  tools: readonly EngineerTool[],
  assertCurrent: () => void
): void {
  const allow = new Set(
    tools
      .filter((tool) => tool.safetyLevel === 'read_only' || tool.safetyLevel === 'local_artifact')
      .map((tool) => tool.name)
  )
  approved.set(serverId, { allow, assertCurrent })
}

export function clearEngineerMcpPolicy(serverId: string): void {
  approved.delete(serverId)
}

export function setEngineerMcpBindings(agentId: string, serverIds: readonly string[]): void {
  if (!serverIds.length && !approvedByAgent.has(agentId)) return
  if (serverIds.length) approvedByAgent.set(agentId, new Set(serverIds))
  else approvedByAgent.delete(agentId)
  policyChanges.emit(agentId)
}

export function onEngineerMcpPolicyChanged(agentId: string, listener: () => void): { dispose: () => void } {
  policyChanges.on(agentId, listener)
  return {
    dispose: () => {
      policyChanges.off(agentId, listener)
    }
  }
}

export function isEngineerMcpToolAllowed(server: { id: string; reference?: string | null }, name: string): boolean {
  if (!server.reference?.startsWith('cowork-engineer:mcp:resource:')) return true
  return isApprovedTool(server.id, name)
}

export function isApprovedEngineerSessionTool(agentId: string, serverId: string, name: string): boolean {
  return approvedByAgent.get(agentId)?.has(serverId) === true && isApprovedTool(serverId, name)
}

function isApprovedTool(serverId: string, name: string): boolean {
  const policy = approved.get(serverId)
  if (!policy) return false
  try {
    policy.assertCurrent()
    return policy.allow.has(name)
  } catch {
    approved.delete(serverId)
    return false
  }
}
