import type { McpServer } from '@shared/data/types/mcpServer'

export type McpRuntimeStatusState = 'disabled' | 'connecting' | 'connected' | 'error' | 'unknown'

export function getMcpAuthorizationLabel(
  server: Pick<McpServer, 'isActive' | 'shouldConfig' | 'isTrusted'>,
  state: McpRuntimeStatusState,
  authorizing = false
): string {
  if (!server.isActive || state === 'disabled') return '已停用'
  if (server.shouldConfig) return '待配置'
  if (authorizing) return '授权中'
  return server.isTrusted === true ? '已授权' : '待授权'
}

export function getMcpRuntimeStatusLabel(server: Pick<McpServer, 'isActive'>, state: McpRuntimeStatusState): string {
  if (!server.isActive || state === 'disabled') return '已停用'
  if (state === 'connected') return '已连接'
  if (state === 'connecting') return '连接中'
  if (state === 'error') return '连接失败'
  return '未连接'
}

export function getMcpConnectorStatusLabel(
  server: Pick<McpServer, 'isActive' | 'shouldConfig' | 'isTrusted'>,
  state: McpRuntimeStatusState,
  authorizing = false
): string {
  return `${getMcpRuntimeStatusLabel(server, state)} · ${getMcpAuthorizationLabel(server, state, authorizing)}`
}

export function getMcpConnectorActionLabel(
  server: Pick<McpServer, 'isActive' | 'isTrusted'>,
  state: McpRuntimeStatusState,
  t: (key: string, options?: { defaultValue?: string }) => string
): string {
  return server.isActive && state === 'connected' && server.isTrusted !== true
    ? t('workspace.resources.engineerGoAuthorize', { defaultValue: '去授权' })
    : t('workspace.resources.engineerGoConnect', { defaultValue: '去连接' })
}
