import * as z from 'zod'

import type { SkillsConnectorsSearch } from '@renderer/routes/app/skills-connectors'

import { MCP_PROVIDER_ENTRIES } from './mcpDiscovery'

export function legacyCatalogSearch(path: string): SkillsConnectorsSearch | undefined {
  const [pathname, query] = path.split('#')[0].split('?')
  if (/^\/settings\/skills(?:\/|$)/i.test(pathname)) return { tab: 'skill' }
  const match = /^\/settings\/mcp(?:\/(.*?))?\/?$/i.exec(pathname)
  if (!match) return

  const section = match[1]
  if (section === 'npx-search' || section === 'mcp-install') return { tab: 'connector' }
  if (section === 'builtin') return { tab: 'connector', connectorView: 'builtin' }
  if (section === 'marketplaces') return { tab: 'connector', connectorView: 'marketplace' }
  const provider = MCP_PROVIDER_ENTRIES.find(({ key }) => key === section)
  if (provider) return { tab: 'connector', connectorView: 'providers', connectorProvider: provider.key }

  const search: SkillsConnectorsSearch = { tab: 'connector', connectorView: 'installed' }
  if (section === 'servers') {
    const requestId = z.uuid().safeParse(new URLSearchParams(query).get('protocolInstallRequestId'))
    if (requestId.success) search.protocolInstallRequestId = requestId.data
  }
  const detail = section?.match(/^settings\/([^/]+)$/)
  if (detail) {
    try {
      search.serverId = decodeURIComponent(detail[1])
    } catch {
      // A malformed legacy link can still open the installed list.
    }
  }
  return search
}
