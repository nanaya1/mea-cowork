import type { ElectronAPI } from '@electron-toolkit/preload'

import type { WindowApiType } from './preload'

/** you don't need to declare this in your code, it's automatically generated */
declare global {
  interface Window {
    electron: ElectronAPI
    api: WindowApiType
    profileBootstrap: {
      passwordLogin: (input: { identifier: string; password: string }) => Promise<unknown>
      enterpriseLogin: () => Promise<unknown>
      onAuthError: (listener: (value: unknown) => void) => () => void
      adoptLegacy: () => Promise<unknown>
      cancelSwitch: () => Promise<unknown>
      exportDiagnostics: () => Promise<unknown>
    }
  }
}
