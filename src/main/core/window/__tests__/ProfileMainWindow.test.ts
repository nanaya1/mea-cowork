import type { BrowserWindow } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import {
  activateProfileMainWindow,
  isProfileMainWindowInactive,
  prepareProfileMainWindow,
  retainProfileMainWindow,
  takeProfileMainWindow
} from '../ProfileMainWindow'

vi.mock('electron', () => ({
  nativeImage: {
    createFromPath: () => ({ toDataURL: () => 'data:image/png;base64,' })
  }
}))

function createWindow() {
  const contents = {
    isDestroyed: vi.fn(() => false),
    loadURL: vi.fn(async () => {}),
    navigationHistory: { clear: vi.fn() },
    removeAllListeners: vi.fn(),
    session: {
      clearData: vi.fn(async () => {}),
      clearAuthCache: vi.fn(async () => {}),
      setProxy: vi.fn(async () => {}),
      closeAllConnections: vi.fn(async () => {})
    }
  }
  const window = {
    webContents: contents,
    isDestroyed: vi.fn(() => false),
    removeAllListeners: vi.fn()
  } as unknown as BrowserWindow
  return { window, contents }
}

describe('enterprise main window handoff', () => {
  it('leaves the old document before clearing storage and reuses both the window and webContents', async () => {
    const { window, contents } = createWindow()
    const navigation = Promise.withResolvers<void>()
    contents.loadURL.mockReturnValue(navigation.promise)

    const transition = prepareProfileMainWindow(window)
    expect(isProfileMainWindowInactive(window.webContents)).toBe(true)
    expect(contents.session.clearData).not.toHaveBeenCalled()

    navigation.resolve()
    await transition
    expect(contents.navigationHistory.clear).toHaveBeenCalledOnce()
    expect(contents.session.clearData).toHaveBeenCalledOnce()
    expect(contents.session.clearAuthCache).toHaveBeenCalledOnce()
    expect(contents.session.closeAllConnections).toHaveBeenCalledOnce()

    retainProfileMainWindow(window)
    const next = takeProfileMainWindow()
    expect(next).toBe(window)
    expect(next?.webContents).toBe(contents)
    expect(isProfileMainWindowInactive(window.webContents)).toBe(true)
    activateProfileMainWindow(window)
    expect(isProfileMainWindowInactive(window.webContents)).toBe(false)
    expect(takeProfileMainWindow()).toBeUndefined()
  })

  it('reports cleanup failure to the switch coordinator', async () => {
    const { window, contents } = createWindow()
    contents.session.clearData.mockRejectedValueOnce(new Error('session cleanup failed'))

    await expect(prepareProfileMainWindow(window)).rejects.toThrow('session cleanup failed')
    expect(isProfileMainWindowInactive(window.webContents)).toBe(true)
    expect(contents.session.closeAllConnections).not.toHaveBeenCalled()
  })
})
