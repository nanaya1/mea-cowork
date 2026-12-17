import type { NetworkEndpoint } from './types'

// MEA:provider-branding No built-in remote services are configured for network diagnostics.
export async function builtinEndpoints(): Promise<readonly NetworkEndpoint[]> {
  return []
}
