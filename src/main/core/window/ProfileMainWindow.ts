import type { BrowserWindow } from 'electron'
import { nativeImage, session } from 'electron'

import brandLogoPath from '../../../../build/logo.png?asset'

import loadingStyles from '../../../renderer/windows/main/boot-loading.css?raw'

const partition = 'enterprise-main-window'
let retainedWindow: BrowserWindow | undefined
const inactiveContents = new WeakSet<Electron.WebContents>()
let transitionPage: string | undefined

export function isProfileMainWindowInactive(contents: Electron.WebContents): boolean {
  return inactiveContents.has(contents)
}

function getTransitionPage(): string {
  if (transitionPage) return transitionPage
  const logo = nativeImage.createFromPath(brandLogoPath).toDataURL()
  transitionPage = `data:text/html,${encodeURIComponent(`<!doctype html>
    <meta charset="utf-8">
    <meta name="color-scheme" content="light dark">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
    <style>${loadingStyles}</style>
    <div class="boot-loading" role="status" aria-label="正在切换工作空间">
      <div class="boot-loading-ring"><img src="${logo}" alt=""></div>
    </div>
  `)}`
  return transitionPage
}
const reusedWindows = new WeakSet<BrowserWindow>()

export function getProfileMainWindowSession(): Electron.Session {
  return session.fromPartition(partition)
}

export function takeProfileMainWindow(): BrowserWindow | undefined {
  const window = retainedWindow
  retainedWindow = undefined
  if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return undefined
  reusedWindows.add(window)
  return window
}

export function isReusedProfileMainWindow(window: BrowserWindow): boolean {
  return reusedWindows.has(window)
}

export async function prepareProfileMainWindow(window: BrowserWindow): Promise<void> {
  const contents = window.webContents
  // MEA:enterprise-single-layer-window Leave the former document before clearing the shared main-page session.
  inactiveContents.add(contents)
  await contents.loadURL(getTransitionPage())
  contents.navigationHistory.clear()
  await contents.session.clearData()
  await contents.session.clearAuthCache()
  await contents.session.setProxy({ mode: 'system' })
  await contents.session.closeAllConnections()
}

export function retainProfileMainWindow(window: BrowserWindow): void {
  window.webContents.removeAllListeners()
  window.removeAllListeners()
  retainedWindow = window
}

export function activateProfileMainWindow(window: BrowserWindow): void {
  inactiveContents.delete(window.webContents)
}

export function restrictProfileLoginWindow(window: BrowserWindow): void {
  const contents = window.webContents
  inactiveContents.add(contents)
  const deny = (event: Electron.Event) => event.preventDefault()
  contents.on('will-navigate', deny)
  contents.on('will-frame-navigate', deny)
  contents.on('will-redirect', deny)
  contents.on('will-attach-webview', deny)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}
