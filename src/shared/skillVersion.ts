import { gt, valid } from 'semver'

function normalize(value: string) {
  const match = /^v?(\d+(?:\.\d+){0,2})([-+].*)?$/i.exec(value.trim())
  if (!match) return null
  const parts = match[1].split('.')
  return valid([...parts, ...Array(3 - parts.length).fill('0')].join('.') + (match[2] ?? ''))
}

export function hasSkillUpdate(local: string | null | undefined, remote: string) {
  const from = local && normalize(local)
  const to = normalize(remote)
  return !!from && !!to && gt(to, from)
}

export function parseSkillHubSource(url?: string | null) {
  const match = /^skillhub:([a-z0-9-]+)@(.+)$/.exec(url ?? '')
  if (!match) return
  try {
    return { id: match[1], version: decodeURIComponent(match[2]) }
  } catch {
    return
  }
}

export function hasSkillHubUpdate(source: string | null | undefined, id: string, version: string) {
  const local = parseSkillHubSource(source)
  return local?.id === id && hasSkillUpdate(local.version, version)
}
