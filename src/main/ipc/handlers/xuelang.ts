import { gatewayOAuthService } from '@main/services/oauth/CherryInOAuthService'
import type { xuelangRequestSchemas } from '@shared/ipc/schemas/xuelang'
import type { IpcHandlersFor } from '@shared/ipc/types'

export const xuelangHandlers: IpcHandlersFor<typeof xuelangRequestSchemas> = {
  'xuelang.get_balance': ({ apiHost, providerId }) => gatewayOAuthService.getBalance(apiHost, providerId),
  'xuelang.logout': ({ apiHost, providerId }) => gatewayOAuthService.logout(apiHost, providerId)
}
