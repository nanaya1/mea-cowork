import { cherryCloudErrorCodes } from '@shared/ipc/errors/cherryCloud'
import { IpcError } from '@shared/ipc/errors/IpcError'
import type { CherryCloudStatus, cherryCloudRequestSchemas } from '@shared/ipc/schemas/cherryCloud'
import type { IpcHandlersFor } from '@shared/ipc/types'

// Legacy clients can inspect signed-out state without loading a cloud account or opening a browser.
const signedOut = (): CherryCloudStatus => ({
  scopeId: 'disabled',
  revision: 0,
  phase: 'signed-out',
  accountId: null,
  displayName: null
})

async function unavailable(): Promise<never> {
  throw new IpcError(cherryCloudErrorCodes.LOGIN_SERVICE_UNAVAILABLE, '雪浪工匠已禁用该服务')
}

export const cherryCloudHandlers: IpcHandlersFor<typeof cherryCloudRequestSchemas> = {
  'cherry_cloud.status.get': async () => signedOut(),
  'cherry_cloud.account_origin.get': unavailable,
  'cherry_cloud.login.start': unavailable,
  'cherry_cloud.subscription.start': unavailable,
  'cherry_cloud.login.cancel': async () => signedOut(),
  'cherry_cloud.session.revoke': async () => signedOut(),
  'cherry_cloud.models.sync': async () => ({
    entitledModelIds: [],
    freeModelIds: [],
    availableModelIds: { agent: [], general: [] },
    quotaExhaustedModelIds: []
  }),
  'cherry_cloud.account.get': async () => ({
    status: signedOut(),
    reason: 'initial',
    account: { freshness: 'unknown', error: null },
    models: { freshness: 'unknown', error: null },
    plans: { freshness: 'unknown', error: null }
  }),
  'cherry_cloud.account.refresh': async () => ({ outcome: 'signed-out', status: signedOut() }),
  'cherry_cloud.account_portal.open': async () => ({ outcome: 'superseded' }),
  'cherry_cloud.public_plans.get': async () => ({ measured_at: new Date().toISOString(), plans: [] }),
  'cherry_cloud.analytics.track': async () => {},
  'cherry_cloud.notifications.active.get': async () => false
}
