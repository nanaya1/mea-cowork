import { beforeEach, describe, expect, it, vi } from 'vitest'

import { preferenceService } from '@data/PreferenceService'

import { backupToNutstore, restoreFromNutstore } from '../NutstoreService'

const mocks = vi.hoisted(() => ({
  decryptToken: vi.fn(),
  backupToWebdav: vi.fn(),
  restoreFromWebdav: vi.fn()
}))

describe('Nutstore backups', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    await preferenceService.set('data.backup.nutstore.token', 'encrypted-token')
    await preferenceService.set('data.backup.nutstore.path', '/cherry-studio')
    mocks.decryptToken.mockResolvedValue({ username: 'user', access_token: 'access-token' })
    Object.assign(window.api, {
      backup: { backupToWebdav: mocks.backupToWebdav, restoreFromWebdav: mocks.restoreFromWebdav },
      nutstore: { decryptToken: mocks.decryptToken }
    })
  })

  it('uses saved credentials and the original WebDAV directory without a new login', async () => {
    mocks.backupToWebdav.mockResolvedValueOnce({ result: true, cleanupFailed: false })
    await backupToNutstore({ customFileName: 'saved' })
    expect(mocks.decryptToken).toHaveBeenCalledWith('encrypted-token')
    expect(mocks.backupToWebdav).toHaveBeenCalledWith(
      expect.objectContaining({
        webdavUser: 'user',
        webdavPass: 'access-token',
        webdavPath: '/cherry-studio',
        fileName: 'saved.zip'
      })
    )
  })

  it('propagates restore failures to the backup manager UI', async () => {
    const error = new Error('Unsupported backup version')
    mocks.restoreFromWebdav.mockRejectedValue(error)

    await expect(restoreFromNutstore('backup.zip')).rejects.toBe(error)
  })
})
