import { XUELANG_API_HOST } from '@shared/utils/constants'

export const XUELANG_CONFIG = {
  CLIENT_ID: '2a348c87-bae1-4756-a62f-b2e97200fd6d',
  ALLOWED_HOSTS: [XUELANG_API_HOST],
  REDIRECT_URI: 'meacowork://oauth/callback',
  SCOPES: 'profile email offline_access balance:read usage:read tokens:read tokens:write'
} as const
