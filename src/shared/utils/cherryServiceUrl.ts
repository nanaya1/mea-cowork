import { isManagedCherryProviderId } from '@shared/data/presets/cherryai'

export const MODEL_SERVICE_DISABLED_MESSAGE = 'MEA Cowork 已禁用该模型服务'

export function isBlockedCherryProvider(id: string, presetId?: string | null): boolean {
  return [id, presetId].some((value) => value != null && (value === 'cherryin' || isManagedCherryProviderId(value)))
}

const domains = ['cherry-ai.com', 'cherryai.com', 'cherryai.com.cn', 'cherryin.ai', 'cherryin.dev', 'cherryin.net']
const repositoryHosts = [
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'gitcode.com',
  'api.gitcode.com',
  'raw.gitcode.com'
]

export function isBlockedCherryServiceUrl(value: string): boolean {
  const url = URL.parse(value)
  if (!url) return false
  const host = url.hostname.replace(/\.$/, '')
  if (domains.some((domain) => host === domain || host.endsWith(`.${domain}`))) return true
  if (!repositoryHosts.includes(host)) return false
  if (host === 'api.github.com') return /^\/repos\/cherryhq(?:\/|$)/i.test(url.pathname)
  if (host === 'api.gitcode.com') return /^\/api\/v5\/repos\/cherryhq(?:\/|$)/i.test(url.pathname)
  return /^\/cherryhq(?:\/|$)/i.test(url.pathname)
}
