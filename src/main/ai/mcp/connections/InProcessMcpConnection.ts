import { InMemoryTransport } from '@modelcontextprotocol/client'
import { serveStdio } from '@modelcontextprotocol/server/stdio'

import type { BuiltinMcpEndpoint } from '../servers/factory'
import { ClientMcpConnection } from './ClientMcpConnection'
import type { McpConnection, McpConnectionEvents } from './McpConnection'

export async function createInProcessMcpConnection({
  appVersion,
  endpoint,
  events,
  connectTimeoutMs,
  protocol = 'modern'
}: {
  appVersion: string
  endpoint: BuiltinMcpEndpoint
  events: McpConnectionEvents
  connectTimeoutMs: number
  protocol?: 'modern' | 'legacy'
}): Promise<McpConnection> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const modern = protocol === 'modern'
  const handle = serveStdio(() => endpoint.createServer(), {
    transport: serverTransport,
    legacy: modern ? 'reject' : 'serve'
  })
  const connection = new ClientMcpConnection(
    { name: 'MEA Cowork', version: appVersion },
    {
      capabilities: {
        elicitation: { form: {}, url: {} },
        sampling: {},
        roots: {}
      },
      versionNegotiation: modern
        ? { mode: { pin: '2026-07-28' }, probe: { timeoutMs: 10_000, maxRetries: 0 } }
        : { mode: 'legacy' }
    },
    events
  )

  try {
    await connection.connect(clientTransport, { timeout: connectTimeoutMs })
    if (connection.era !== protocol) {
      throw new Error(`Builtin MCP endpoint negotiated unexpected ${connection.era} era`)
    }
  } catch (error) {
    await connection.close().catch(() => undefined)
    await handle.close().catch(() => undefined)
    await endpoint.close().catch(() => undefined)
    throw error
  }

  // ClientMcpConnection runs hooks after client.close(), preserving the
  // required client → serveStdio → activation-backend shutdown order.
  connection.addCloseHook(() => handle.close())
  connection.addCloseHook(() => endpoint.close())
  return connection
}
