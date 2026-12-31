import { OPENAI_CODEX_PROVIDER_ID } from '@shared/data/presets/codex'
import { GROK_CLI_PROVIDER_ID } from '@shared/data/presets/grokCli'

import { codexOAuthProvider } from './providers/codex'
import { grokOAuthProvider } from './providers/grok'
import type { OAuthRuntimeProviderDefinition } from './types'

/** Enterprise model credentials are provisioned by the management server. */
export const oauthProviderDefinitions = {
  [OPENAI_CODEX_PROVIDER_ID]: codexOAuthProvider,
  [GROK_CLI_PROVIDER_ID]: grokOAuthProvider
} satisfies Record<string, OAuthRuntimeProviderDefinition>

export type OAuthProviderId = keyof typeof oauthProviderDefinitions
