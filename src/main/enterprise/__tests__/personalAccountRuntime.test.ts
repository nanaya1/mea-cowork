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

const holdWork = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(app.getLocale).mockReturnValue('zh-CN')
  Object.assign(BrowserWindow, { getFocusedWindow: () => null })
  holdWork.mockReset().mockReturnValue({ generation: false, upload: false, dispose: vi.fn() })
  Object.assign(application, { holdPersonalProfileWorkAdmission: holdWork })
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

it.each([
  { generation: true, upload: false, message: '退出登录将停止当前生成。' },
  { generation: false, upload: true, message: '退出登录将中止当前上传。' },
  { generation: true, upload: true, message: '退出登录将停止当前生成并中止上传。' }
])('describes active work when signing out with generation=$generation and upload=$upload', async (work) => {
  holdWork.mockReturnValueOnce({ generation: work.generation, upload: work.upload, dispose: vi.fn() })

  await expect(changePersonalAccount(null, { title: '退出登录', cancel: '取消', proceed: '退出登录' })).resolves.toBe(
    'cancelled'
  )

  expect(dialog.showMessageBox).toHaveBeenCalledWith(
    expect.objectContaining({ title: '退出登录', message: work.message, buttons: ['取消', '停止并退出登录'] })
  )
})
