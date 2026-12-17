import type { McpServer } from '@shared/data/types/mcpServer'
import type { McpServerLogEntry } from '@shared/types/mcp'

export { toCreateMcpServerDto, toUpdateMcpServerDto } from '@renderer/utils/mcpServerDraft'

export function getMcpProviderLabel(server: McpServer) {
  return server.installSource === 'builtin' && server.provider === 'MEA Cowork' ? '雪浪工匠' : server.provider
}

/**
 * Pretty-print an MCP log entry's `data` payload: raw strings pass through,
 * structured data becomes pretty-printed JSON.
 */
export const formatMcpLogData = (data: unknown): string =>
  typeof data === 'string' ? data : JSON.stringify(data, null, 2)

/**
 * Format a single MCP log entry as `[HH:MM:SS] [LEVEL] message`, with any
 * `data` payload on the following lines.
 */
const formatMcpLog = (log: McpServerLogEntry): string => {
  const data = log.data ? `\n${formatMcpLogData(log.data)}` : ''
  return `[${new Date(log.timestamp).toLocaleTimeString()}] [${log.level.toUpperCase()}] ${log.message}${data}`
}

/** Join MCP log entries into the newline-separated copy payload. */
export const formatMcpLogs = (logs: McpServerLogEntry[]): string => logs.map(formatMcpLog).join('\n')
