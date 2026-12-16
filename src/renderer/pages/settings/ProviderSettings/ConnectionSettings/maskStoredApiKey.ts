import { maskApiKey } from '@renderer/utils/api'

export function maskStoredApiKey(key: string): string {
  // MEA:personal-profile-startup Managed keys arrive already masked by the main process.
  if (/^.{2}\*{4}.{4}$/.test(key)) return key
  const masked = maskApiKey(key)
  return masked === key ? '••••••••' : masked
}
