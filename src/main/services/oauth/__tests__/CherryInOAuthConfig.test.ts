import { expect, it } from 'vitest'

import { validateGatewayApiHost } from '../CherryInOAuthConfig'

it('reports the disabled provider restriction', () => {
  expect(() => validateGatewayApiHost('cherryin', 'https://open.cherryin.ai')).toThrow('雪浪工匠已禁用该服务商')
})
