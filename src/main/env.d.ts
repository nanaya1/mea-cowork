/// <reference types="vite/client" />

import type { AppEdition } from '@shared/types/appEdition'

declare global {
  const __APP_EDITION__: AppEdition
  const __XUELANG_API_ORIGIN__: string

  interface ImportMetaEnv {
    readonly MAIN_VITE_ORG_SERVER_BASE_URL?: string
    readonly MAIN_VITE_ORG_WEB_BASE_URL?: string
    readonly MAIN_VITE_PERSONAL_OAUTH_CLIENT_ID?: string
    readonly MAIN_VITE_SKILLHUB_BASE_URL?: string
    readonly MAIN_VITE_ORG_RSA_PUBLIC_KEY?: string
    readonly MAIN_VITE_OFFICIAL_API_BASE_URL?: string
    readonly MAIN_VITE_OFFICIAL_LOGIN_URL?: string
    readonly MAIN_VITE_POSTHOG_KEY?: string
  }
}
