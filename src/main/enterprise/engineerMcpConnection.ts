import { createHash } from 'node:crypto'

import { mcpServerService } from '@data/services/McpServerService'
import type { EngineerConnector } from '@shared/data/types/officialEngineer'

import { clearEngineerMcpPolicy, setEngineerMcpPolicy } from './engineerMcpPolicy'
import type { requirePersonalResourceSession } from './personalAccountRuntime'
import type { PersonalResourceClient } from './PersonalResourceClient'
import { personalConnectorType } from './PersonalResourceClient'

type ResourceSession = ReturnType<typeof requirePersonalResourceSession>

export function engineerMcpReference(serverInstanceId: string, id: number): string {
  const source = createHash('sha256').update(serverInstanceId).digest('hex')
  return `cowork-engineer:mcp:resource:${source}:${id}`
}

export function managedMcpReference(serverInstanceId: string, id: string | number): string {
  const source = createHash('sha256').update(serverInstanceId).digest('hex')
  return `cowork-resource:mcp:${source}:${id}`
}

export async function syncEngineerMcp(
  client: PersonalResourceClient,
  session: ResourceSession,
  connector: EngineerConnector,
  engineerId: number,
  installedId?: string
) {
  const remote = await client.getConnector(String(connector.id))
  const type = personalConnectorType(remote.transportType)
  const url = URL.parse(remote.baseUrl ?? '')
  if (
    !type ||
    type === 'stdio' ||
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new Error('工程师连接器没有可用的远程连接地址')
  }

  const reference = managedMcpReference(session.serverInstanceId, connector.id)
  const previousReference = engineerMcpReference(session.serverInstanceId, connector.id)
  const rows = mcpServerService.list({}).items
  const legacy = `cowork-engineer:mcp:${engineerId}:${connector.slug}:`
  const existing =
    rows.find(
      (row) =>
        row.id === installedId &&
        (row.reference === reference || row.reference === previousReference || row.reference?.startsWith(legacy))
    ) ??
    rows.find((row) => row.reference === reference) ??
    rows.find((row) => row.reference === previousReference) ??
    rows.find((row) => row.reference?.startsWith(legacy))
  const targetChanged = existing && (existing.baseUrl !== url.href || existing.type !== type)
  const name = remote.displayName?.trim() || remote.name
  const config = {
    name: rows.some((row) => row.id !== existing?.id && row.name === name)
      ? `${name} (雪浪工匠 ${connector.id})`
      : name,
    description: remote.description ?? '',
    type,
    baseUrl: url.href,
    reference: existing?.reference === previousReference ? previousReference : reference
  }
  session.assertCurrent()

  // 同一连接地址保留用户设置；地址变化后重新确认信任和授权
  const server = existing
    ? existing.reference !== config.reference || targetChanged
      ? mcpServerService.update(existing.id, {
          ...config,
          ...(targetChanged ? { headers: {}, isActive: false, isTrusted: false } : {})
        })
      : existing
    : mcpServerService.create({
        ...config,
        tags: ['engineer', 'official'],
        installSource: 'manual',
        isActive: false,
        isTrusted: false
      })
  if (targetChanged) clearEngineerMcpPolicy(server.id)
  setEngineerMcpPolicy(server.id, connector.tools, session.assertCurrent)
  return { server, created: !existing }
}
