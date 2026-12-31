import { describe, expect, it } from 'vitest'

import { getCatalogAvatarStyle, getCatalogInitial } from '@renderer/components/resourceCatalog/CatalogCard'

describe('connectorAvatar', () => {
  it('按 Unicode 字符取连接器名称首字', () => {
    expect(getCatalogInitial('  filesystem')).toBe('F')
    expect(getCatalogInitial('天气服务')).toBe('天')
    expect(getCatalogInitial('')).toBe('?')
  })

  it('同名连接器始终使用相同回退样式', () => {
    expect(getCatalogAvatarStyle('filesystem')).toBe(getCatalogAvatarStyle('filesystem'))
    expect(getCatalogAvatarStyle('filesystem').backgroundColor).toMatch(/^#[0-9a-f]{6}$/)
  })
})
