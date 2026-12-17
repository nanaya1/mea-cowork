import { expect, it } from 'vitest'

import { cherryCloudErrorCodes } from '@shared/ipc/errors/cherryCloud'
import { cherryCloudAccountReceiptSchema } from '@shared/ipc/schemas/cherryCloud'

import { cherryCloudHandlers } from '../cherryCloud'

const ctx = { senderId: 'w1' }

it('keeps legacy clients signed out without exposing plans, models or notifications', async () => {
  const receipt = await cherryCloudHandlers['cherry_cloud.account.get'](undefined, ctx)
  expect(cherryCloudAccountReceiptSchema.parse(receipt).status.phase).toBe('signed-out')
  expect(await cherryCloudHandlers['cherry_cloud.models.sync'](undefined, ctx)).toMatchObject({ entitledModelIds: [] })
  expect(await cherryCloudHandlers['cherry_cloud.public_plans.get'](undefined, ctx)).toMatchObject({ plans: [] })
  expect(await cherryCloudHandlers['cherry_cloud.notifications.active.get'](undefined, ctx)).toBe(false)
})
it('rejects legacy login, account website and subscription requests with the disabled service error', async () => {
  const error = { code: cherryCloudErrorCodes.LOGIN_SERVICE_UNAVAILABLE, message: '雪浪工匠已禁用该服务' }
  await expect(cherryCloudHandlers['cherry_cloud.login.start'](undefined, ctx)).rejects.toMatchObject(error)
  await expect(cherryCloudHandlers['cherry_cloud.account_origin.get'](undefined, ctx)).rejects.toMatchObject(error)
  await expect(
    cherryCloudHandlers['cherry_cloud.subscription.start'](
      { source: 'settings', flowId: '747c0feb-4471-4239-996b-413d96fc30dd' },
      ctx
    )
  ).rejects.toMatchObject(error)
})
