import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('profileBootstrap', {
  // enterLocal: () => ipcRenderer.invoke('profile-bootstrap:enter-local'),
  passwordLogin: (input: { identifier: string; password: string }) =>
    ipcRenderer.invoke('profile-bootstrap:password-login', input),
  enterpriseLogin: () => ipcRenderer.invoke('profile-bootstrap:enterprise-login'),
  onAuthError: (listener: (value: unknown) => void) => {
    const callback = (_event: Electron.IpcRendererEvent, value: unknown) => listener(value)
    ipcRenderer.on('profile-bootstrap:auth-error', callback)
    return () => ipcRenderer.removeListener('profile-bootstrap:auth-error', callback)
  },
  adoptLegacy: () => ipcRenderer.invoke('profile-bootstrap:adopt-legacy'),
  // startupState: () => ipcRenderer.invoke('profile-bootstrap:startup-state'),
  // retryRecovery: () => ipcRenderer.invoke('profile-bootstrap:retry-recovery'),
  cancelSwitch: () => ipcRenderer.invoke('profile-bootstrap:cancel-switch'),
  // selectSignedOut: () => ipcRenderer.invoke('profile-bootstrap:select-signed-out'),
  // selectLocal: () => ipcRenderer.invoke('profile-bootstrap:select-local'),
  exportDiagnostics: () => ipcRenderer.invoke('profile-bootstrap:export-diagnostics')
})
