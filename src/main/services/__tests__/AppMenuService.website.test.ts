import { defaultServiceInstances } from '@test-mocks/main/application'
import { MockMainPreferenceServiceUtils } from '@test-mocks/main/PreferenceService'
import type { MenuItemConstructorOptions } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle'
import { t } from '@main/i18n'

const { menu } = vi.hoisted(() => ({
  menu: {
    buildFromTemplate: vi.fn((template: MenuItemConstructorOptions[]) => ({ template })),
    setApplicationMenu: vi.fn()
  }
}))

vi.mock('electron', () => ({
  app: { name: 'MEA Cowork', getLocale: () => 'en-US', on: vi.fn(), off: vi.fn() },
  BrowserWindow: { getFocusedWindow: () => null },
  Menu: menu
}))

import { AppMenuService } from '../AppMenuService'

const realPlatform = process.platform

describe('AppMenuService official website', () => {
  let service: AppMenuService

  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })
    BaseService.resetInstances()
    MockMainPreferenceServiceUtils.resetMocks()
    service = new AppMenuService()
  })

  afterEach(async () => {
    await service._doDestroy()
    Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true })
  })

  it.each(['zh-CN', 'zh-TW', 'en-US', 'ja-JP'] as const)('keeps vendor links out of Help for %s', async (language) => {
    MockMainPreferenceServiceUtils.setPreferenceValue('app.language', language)
    await service._doInit()
    const template = menu.buildFromTemplate.mock.calls.at(-1)?.[0] as MenuItemConstructorOptions[]
    const help = template.find((item) => item.label === t('appMenu.help'))?.submenu as MenuItemConstructorOptions[]

    expect(help.find((item) => item.label === t('appMenu.doctor'))?.click).toBeTypeOf('function')
    for (const label of [
      t('appMenu.website'),
      t('appMenu.documentation'),
      t('appMenu.feedback'),
      t('appMenu.releases')
    ]) {
      expect(help).not.toContainEqual(expect.objectContaining({ label }))
    }
    expect(defaultServiceInstances.MainWindowService.openWebsite).not.toHaveBeenCalled()
  })
})
