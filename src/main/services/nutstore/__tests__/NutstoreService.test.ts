import { expect, it, vi } from 'vitest'

import { decryptToken } from '../NutstoreService'
import { decryptSecret } from '../sso/lib/index.mjs'

vi.mock('../sso/lib/index.mjs', () => ({ decryptSecret: vi.fn() }))
vi.mock('@main/core/window/dataSpaceSession', () => ({ fetchFromDataSpace: vi.fn() }))

it('decrypts previously issued Nutstore tokens with their original app identifier', async () => {
  const account = { username: 'user', userid: 'id', access_token: 'token' }
  vi.mocked(decryptSecret).mockResolvedValueOnce(JSON.stringify(account))
  await expect(decryptToken('saved-token')).resolves.toEqual(account)
  expect(decryptSecret).toHaveBeenCalledWith({ app: 'cherrystudio', s: 'saved-token' })
})

it('returns no account when the stored token cannot be decrypted', async () => {
  vi.mocked(decryptSecret).mockRejectedValueOnce(new Error('Invalid token'))
  await expect(decryptToken('invalid')).resolves.toBeNull()
})
