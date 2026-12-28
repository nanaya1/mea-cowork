import { AGENT_CREATE_TOOL_NAME, ASSISTANT_CREATE_TOOL_NAME, CONFIG_UPDATE_TOOL_NAME } from './builtinTools'
import { CHERRY_TOOLS_MCP_SERVER, MEACOWORK_TOOLS_MCP_SERVER } from './tools/mcpToolName'

/** `update` changes another Agent, `self_update` the calling Agent. */
export type AgentConfigToolKind = 'create_agent' | 'create_assistant' | 'update' | 'self_update'

const KIND_BY_TOOL: Record<string, AgentConfigToolKind> = {
  'assistant/create_agent': 'create_agent',
  'assistant/create_assistant': 'create_assistant',
  'assistant/update_agent': 'update',
  [`${CHERRY_TOOLS_MCP_SERVER}/${AGENT_CREATE_TOOL_NAME}`]: 'create_agent',
  [`${CHERRY_TOOLS_MCP_SERVER}/${ASSISTANT_CREATE_TOOL_NAME}`]: 'create_assistant',
  [`${CHERRY_TOOLS_MCP_SERVER}/${CONFIG_UPDATE_TOOL_NAME}`]: 'self_update',
  [`${MEACOWORK_TOOLS_MCP_SERVER}/${AGENT_CREATE_TOOL_NAME}`]: 'create_agent',
  [`${MEACOWORK_TOOLS_MCP_SERVER}/${ASSISTANT_CREATE_TOOL_NAME}`]: 'create_assistant',
  [`${MEACOWORK_TOOLS_MCP_SERVER}/${CONFIG_UPDATE_TOOL_NAME}`]: 'self_update'
}

/** Which Agent create/configure tool a server's tool is; undefined for any other tool. */
export function getAgentConfigToolKind(serverName: string, toolName: string): AgentConfigToolKind | undefined {
  // Pi sanitizes MCP server ids by replacing hyphens with underscores.
  const normalizedServer =
    serverName === 'cherry_tools'
      ? CHERRY_TOOLS_MCP_SERVER
      : serverName === 'meacowork_tools'
        ? MEACOWORK_TOOLS_MCP_SERVER
        : serverName
  return KIND_BY_TOOL[`${normalizedServer}/${toolName}`]
}
