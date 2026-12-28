import { ContentBlockSchema } from '@modelcontextprotocol/core'
import type * as z from 'zod'

import { type Assistant, DEFAULT_MCP_MODE, type McpMode } from '@shared/data/types/assistant'
import type { McpServer } from '@shared/data/types/mcpServer'

type ContentBlock = z.infer<typeof ContentBlockSchema>

export function getMcpServerType(url: string): 'streamableHttp' | 'sse' {
  return /\/mcp\/?$/.test(url.split(/[?#]/, 1)[0]) ? 'streamableHttp' : 'sse'
}

export const BuiltinMcpServerNames = {
  flomo: 'flomo',
  qveris: 'qveris',
  mcpAutoInstall: 'mcp-auto-install',
  memory: 'memory',
  sequentialThinking: 'sequentialthinking',
  braveSearch: 'brave-search',
  fetch: 'fetch',
  filesystem: 'filesystem',
  difyKnowledge: 'dify-knowledge',
  python: 'python',
  didiMcp: 'didi-mcp',
  browser: 'browser',
  nowledgeMem: 'nowledge-mem',
  hub: 'hub'
} as const

export const LEGACY_MCP_AUTO_INSTALL_NAME = '@cherry/mcp-auto-install'

export function isMcpAutoInstallName(name: string): boolean {
  return name === BuiltinMcpServerNames.mcpAutoInstall || name === LEGACY_MCP_AUTO_INSTALL_NAME
}

export type BuiltinMcpServerName = (typeof BuiltinMcpServerNames)[keyof typeof BuiltinMcpServerNames]

export const BuiltinMcpServerNamesArray = Object.values(BuiltinMcpServerNames)

export const isBuiltinMcpServerName = (name: string): name is BuiltinMcpServerName => {
  return BuiltinMcpServerNamesArray.some((n) => n === name)
}

export type BuiltinMcpServer = McpServer & {
  type: 'inMemory' | 'stdio'
  name: BuiltinMcpServerName
}

export const isInMemoryBuiltinMcpServer = (server: McpServer): server is BuiltinMcpServer & { type: 'inMemory' } => {
  return server.type === 'inMemory' && isBuiltinMcpServerName(server.name)
}

/** `settings.mcpMode` if set; else the shared default ('manual' — only linked
 *  servers; with zero links that resolves to no tools, same as 'disabled'). */
export function getEffectiveMcpMode(assistant: Pick<Assistant, 'settings'>): McpMode {
  return assistant.settings?.mcpMode ?? DEFAULT_MCP_MODE
}

export const isBrowserMcpServer = (server: Pick<McpServer, 'type' | 'name'>): boolean =>
  server.type === 'inMemory' && server.name === BuiltinMcpServerNames.browser

/**
 * Spec-aligned guard for a single MCP `CallToolResult` content block
 * (text / image / audio / resource_link / embedded resource).
 */
export const isMcpContentBlock = (value: unknown): value is ContentBlock => {
  return ContentBlockSchema.safeParse(value).success
}
