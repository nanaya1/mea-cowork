import type { McpServer } from '@shared/data/types/mcpServer'

export async function connectEngineerConnector(
  server: McpServer,
  deps: {
    ensureTrusted: (server: McpServer) => Promise<McpServer | null>
    update: (active: boolean) => Promise<unknown>
    getVersion: () => Promise<unknown>
    refreshTools: () => Promise<unknown>
    stop: () => Promise<unknown>
    refetch: () => Promise<unknown>
  }
) {
  if (!(await deps.ensureTrusted(server))) throw new Error('authorization cancelled')
  let activated = false
  try {
    await deps.update(true)
    activated = true
    await deps.getVersion()
    await deps.refreshTools()
    await deps.refetch()
  } catch (error) {
    if (activated) {
      await deps.update(false).catch(() => undefined)
      await deps.stop().catch(() => undefined)
      await deps.refetch().catch(() => undefined)
    }
    throw error
  }
}
