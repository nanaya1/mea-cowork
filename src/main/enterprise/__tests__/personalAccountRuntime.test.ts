import { app, BrowserWindow, dialog } from 'electron'
import { beforeEach, expect, it, vi } from 'vitest'

import { application } from '@application'

import { changePersonalAccount } from '../personalAccountRuntime'

vi.mock('@main/core/preboot/userDataLocation', () => ({ getPersonalDataRoot: () => '/test' }))
vi.mock('@main/core/preboot/personalProfileSelection', () => ({
  readPersonalProfileSelection: () => ({ kind: 'account', serverInstanceId: 'server', userId: '7' }),
  personalCredentialPath: () => ''
}))
vi.mock('../personalLegacyImport', () => ({}))
vi.mock('../personalModelSync', () => ({}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(app.getLocale).mockReturnValue('zh-CN')
  Object.assign(BrowserWindow, { getFocusedWindow: () => null })
  Object.assign(application, {
    holdPersonalProfileWorkAdmission: () => ({ generation: false, upload: false, dispose: vi.fn() })
  })
  vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 0, checkboxChecked: false })
})

it.each([
  ['退出登录', '退出登录'],
  [undefined, '切换数据空间？']
])('shows the confirmation title for a sign-out request with title %s', async (title, expected) => {
  const confirmation = { title, cancel: '取消', proceed: '退出登录' }

  await expect(changePersonalAccount(null, confirmation)).resolves.toBe('cancelled')

  expect(dialog.showMessageBox).toHaveBeenCalledWith(
    expect.objectContaining({ title: expected, message: '退出 雪浪工匠 登录？', buttons: ['取消', '退出登录'] })
  )
})
