import { discoverOAuthServerInfo, IssuerMismatchError } from '@modelcontextprotocol/client'
import { expect, it, vi } from 'vitest'

import { withPhmDiscovery } from '../phmDiscovery'

const issuer = 'https://connect.xuelangyun.com/phm/operation'
const server = new URL(issuer + '/mcp')
const resourceMetadataUrl = new URL(issuer + '/.well-known/oauth-protected-resource')
const legacy = issuer + '/.well-known/oauth-authorization-server'
const standard = 'https://connect.xuelangyun.com/.well-known/oauth-authorization-server/phm/operation'

function discover(actualIssuer: string) {
  const request = withPhmDiscovery(server, async (url) => {
    if (url === resourceMetadataUrl.href) return Response.json({ resource: issuer, authorization_servers: [legacy] })
    if (url === standard) return new Response(null, { status: 404 })
    if (url !== legacy) throw new Error(url)
    return Response.json({
      issuer: actualIssuer,
      authorization_endpoint: issuer + '/authorize',
      token_endpoint: issuer + '/token',
      response_types_supported: ['code']
    })
  })
  return discoverOAuthServerInfo(server, {
    resourceMetadataUrl,
    fetchFn: (input, init) => request(String(input), init)
  })
}

it('discovers the legacy PHM server using the SDK issuer checks', async () => {
  expect(await discover(issuer)).toMatchObject({
    authorizationServerUrl: issuer,
    authorizationServerMetadata: { issuer }
  })
  await expect(discover('https://other.example')).rejects.toBeInstanceOf(IssuerMismatchError)
})

it('leaves other servers, corrected metadata and non-404 responses alone', async () => {
  const response = Response.json({ resource: issuer, authorization_servers: [issuer] })
  const request = vi.fn().mockResolvedValue(response)
  expect(withPhmDiscovery(new URL('https://other.example/mcp'), request)).toBe(request)
  const wrapped = withPhmDiscovery(server, request)
  expect(await wrapped(resourceMetadataUrl.href)).toBe(response)
  expect(await wrapped(standard)).toBe(response)
  const denied = new Response(null, { status: 403 })
  request.mockResolvedValueOnce(denied)
  expect(await wrapped(standard)).toBe(denied)
  expect(request).toHaveBeenCalledTimes(3)
})
