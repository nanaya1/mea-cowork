import { randomUUID } from 'node:crypto'

import type { Session, WebContents, WebPreferences } from 'electron'

import { getDataSpaceSession } from '@main/core/window/dataSpaceSession'

const entries = new Map<string, { scope: string; url: string; assertCurrent: () => void }>()
const guests = new WeakSet<Session>()

export function authorizeToolView(code: string, scope: string, url: string, assertCurrent: () => void) {
  const previous = entries.get(code)
  if (previous?.scope === scope && previous.url === url) {
    previous.assertCurrent = assertCurrent
    return
  }
  entries.set(code, { scope, url, assertCurrent })
}

export function reconcileToolViews(scope: string, codes: Set<string>) {
  for (const [code, entry] of entries) if (scope !== entry.scope || !codes.has(code)) entries.delete(code)
}

export function prepareToolView(code: string, src: string, prefs: WebPreferences) {
  const entry = entries.get(code)
  if (!entry || entry.url !== src) return false
  try {
    entry.assertCurrent()
  } catch {
    return false
  }
  const origin = new URL(src).origin
  const isolated = getDataSpaceSession('toolbox:' + randomUUID(), { cache: false })
  guests.add(isolated)
  isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  isolated.setPermissionCheckHandler(() => false)
  isolated.on('will-download', (event) => event.preventDefault())
  isolated.webRequest.onBeforeRequest((details, callback) => {
    if (details.resourceType !== 'mainFrame') return callback({})
    const url = URL.parse(details.url)
    callback({ cancel: entries.get(code) !== entry || url?.protocol !== 'https:' || url.origin !== origin })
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
