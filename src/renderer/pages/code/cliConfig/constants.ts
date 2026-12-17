import type { EndpointType } from '@shared/data/types/model'

export const CODEX_RESPONSES_ENDPOINT = 'openai-responses'
export const CODEX_CHAT_ENDPOINT = 'openai-chat-completions'

export const QWEN_ENV_KEYS = ['MEACOWORK_QWEN_API_KEY', 'CHERRY_QWEN_API_KEY'] as const
export const HERMES_ENV_KEYS = ['MEACOWORK_HERMES_API_KEY', 'CHERRY_HERMES_API_KEY'] as const

export const OPENCODE_SCHEMA = 'https://opencode.ai/config.json'
export const CLI_PROVIDER_PREFIX = 'meacowork-'
export const CLI_PROVIDER_PREFIXES = [CLI_PROVIDER_PREFIX, 'cherry-'] as const

export const OPEN_CODE_ENDPOINTS: readonly EndpointType[] = [
  'google-generate-content',
  'anthropic-messages',
  'openai-responses',
  'openai-chat-completions'
]

export const PI_ENDPOINTS: readonly EndpointType[] = [
  'google-generate-content',
  'anthropic-messages',
  'openai-responses',
  'openai-chat-completions'
]

export const HERMES_ENDPOINTS: readonly EndpointType[] = [
  'anthropic-messages',
  'openai-responses',
  'openai-chat-completions'
]

export const MINIMAX_ENDPOINTS: readonly EndpointType[] = [
  'anthropic-messages',
  'openai-responses',
  'openai-chat-completions'
]
