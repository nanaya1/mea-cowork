import { expect, it } from 'vitest'

import { validateGatewayApiHost } from '../GatewayOAuthConfig'

it('reports the disabled provider restriction', () => {
  expect(() => validateGatewayApiHost('cherryin', 'https://open.cherryin.ai')).toThrow('MEA Cowork 已禁用该模型服务')
})
