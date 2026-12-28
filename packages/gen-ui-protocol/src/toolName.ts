export const GEN_UI_TOOL_NAME = 'render_ui'

// Agent sessions reach the tool through the in-process MEA tools MCP server.
// Keep the historical ids readable for persisted messages and old clients.
const MEACOWORK_TOOLS_SERVERS = ['meacowork-tools', 'meacowork_tools', 'cherry-tools', 'cherry_tools']

/**
 * Recognizes a `render_ui` call by its wire name: bare in Assistant topics, MCP-prefixed in Agent sessions.
 * With `server`, `name` is the unprefixed tool name of that MCP server.
 */
export function isGenUiToolName(name: string, server?: string): boolean {
  if (server !== undefined) return name === GEN_UI_TOOL_NAME && MEACOWORK_TOOLS_SERVERS.includes(server)
  return (
    name === GEN_UI_TOOL_NAME || MEACOWORK_TOOLS_SERVERS.some((prefix) => name === `mcp__${prefix}__${GEN_UI_TOOL_NAME}`)
  )
}
