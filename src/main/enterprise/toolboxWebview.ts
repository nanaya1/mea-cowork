import { randomUUID } from 'node:crypto'

import type { Session, WebContents, WebPreferences } from 'electron'

import { getDataSpaceSession } from '@main/core/window/dataSpaceSession'

import { parseToolboxUrl } from './ToolboxClient'

type ToolView = {
  scope: string
  src: string
  assertCurrent: () => void
  ticket?: { url: string; expiresAt: number }
}
const entries = new Map<string, ToolView>()
const guests = new WeakSet<Session>()

export function authorizeToolView(
  code: string,
  scope: string,
  url: string,
  assertCurrent: () => void,
  ticketExpiresAt?: number
) {
  if (ticketExpiresAt !== undefined) {
    // 标签只收到本次打开的占位地址，真实回调在内嵌浏览器挂载时交给 Electron。
    const src = 'about:blank#toolbox-' + randomUUID()
    entries.set(code, { scope, src, assertCurrent, ticket: { url, expiresAt: ticketExpiresAt } })
    return src
  }
  const previous = entries.get(code)
  if (previous?.scope === scope && previous.src === url) {
    previous.assertCurrent = assertCurrent
  } else {
    entries.set(code, { scope, src: url, assertCurrent })
  }
  return url
}

export function reconcileToolViews(scope: string, codes: Set<string>) {
  for (const [code, entry] of entries) if (scope !== entry.scope || !codes.has(code)) entries.delete(code)
}

export function prepareToolView(code: string, params: Record<string, string>, prefs: WebPreferences) {
  const entry = entries.get(code)
  if (!entry || entry.src !== params.src) return false
  try {
    entry.assertCurrent()
  } catch {
    return false
  }
  if (entry.src.startsWith('about:blank#toolbox-')) {
    const ticket = entry.ticket
    delete entry.ticket
    if (!ticket || ticket.expiresAt <= Date.now()) return false
    params.src = ticket.url
  }
  const isolated = getDataSpaceSession('toolbox:' + randomUUID(), { cache: false })
  guests.add(isolated)
  isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  isolated.setPermissionCheckHandler(() => false)
  isolated.on('will-download', (event) => event.preventDefault())
  isolated.webRequest.onBeforeRequest((details, callback) => {
    if (details.resourceType !== 'mainFrame') return callback({})
    callback({ cancel: entries.get(code) !== entry || !parseToolboxUrl(details.url) })
  })
  delete prefs.preload
  Object.assign(prefs, {
    session: isolated,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    contextIsolation: true,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false
  })
  return true
}

export function secureToolGuest(contents: WebContents) {
  if (!guests.has(contents.session)) return
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const isolated = contents.session
  contents.once('destroyed', () => {
    void isolated.clearStorageData()
  })
}
