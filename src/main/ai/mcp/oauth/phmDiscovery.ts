// MEA:mcp-connector-discovery The legacy PHM gateway advertises the discovery
// document as issuer and serves it under the application prefix.
const issuer = 'https://connect.xuelangyun.com/phm/operation'
const legacyMetadata = issuer + '/.well-known/oauth-authorization-server'
const standardMetadata = 'https://connect.xuelangyun.com/.well-known/oauth-authorization-server/phm/operation'

export function withPhmDiscovery(server: URL, request: (url: string, init?: RequestInit) => Promise<Response>) {
  if (server.href !== issuer + '/mcp') return request
  return async (url: string, init?: RequestInit) => {
    const response = await request(url, init)
    if ((init?.method ?? 'GET') !== 'GET' || response.redirected) return response
    if (url === standardMetadata && response.status === 404) {
      return request(legacyMetadata, init)
    }
    if (url !== issuer + '/.well-known/oauth-protected-resource' || !response.ok) return response
    const metadata = await response
      .clone()
      .json()
      .catch(() => null)
    const servers = metadata?.authorization_servers
    if (
      metadata?.resource !== issuer ||
      !Array.isArray(servers) ||
      servers.length !== 1 ||
      servers[0] !== legacyMetadata
    ) {
      return response
    }
    return Response.json({ ...metadata, authorization_servers: [issuer] })
  }
}
