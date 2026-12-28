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
import { fetchFromDataSpace } from '@main/core/window/dataSpaceSession'
import { beforeEach, describe } from 'vitest'

import { NUTSTORE_HOST } from '@shared/utils/nutstore'

import { getDirectoryContents } from '../NutstoreService'

function buildPropfindXml(
  directoryHref: string,
  entries: Array<{ href: string; name: string; isDir: boolean; contentLength?: number; contentType?: string }>
): string {
  const responseXml = [
    `<D:response>
      <D:href>${directoryHref}</D:href>
      <D:propstat>
        <D:prop>
          <D:displayname/>
          <D:resourcetype><D:collection/></D:resourcetype>
        </D:prop>
        <D:status>HTTP/1.1 200 OK</D:status>
      </D:propstat>
    </D:response>`,
    ...entries.map(
      (entry) => `<D:response>
      <D:href>${entry.href}</D:href>
      <D:propstat>
        <D:prop>
          <D:displayname>${entry.name}</D:displayname>
          <D:resourcetype>${entry.isDir ? '<D:collection/>' : ''}</D:resourcetype>
          ${entry.contentLength !== undefined ? `<D:getcontentlength>${entry.contentLength}</D:getcontentlength>` : ''}
          ${entry.contentType ? `<D:getcontenttype>${entry.contentType}</D:getcontenttype>` : ''}
        </D:prop>
        <D:status>HTTP/1.1 200 OK</D:status>
      </D:propstat>
    </D:response>`
    )
  ].join('\n')

  return `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:">
${responseXml}
</D:multistatus>`
}

describe('getDirectoryContents', () => {
  beforeEach(() => {
    vi.mocked(fetchFromDataSpace).mockReset()
  })

  it('follows Link rel="next" pagination across pages when using a Fetch Response', async () => {
    const page1Xml = buildPropfindXml('/dav/backups/', [
      { href: '/dav/backups/folder-a/', name: 'folder-a', isDir: true }
    ])
    const page2Xml = buildPropfindXml('/dav/backups/', [
      { href: '/dav/backups/folder-b/', name: 'folder-b', isDir: true }
    ])

    vi.mocked(fetchFromDataSpace)
      .mockResolvedValueOnce(
        new Response(page1Xml, {
          status: 207,
          headers: { Link: '<https://dav.jianguoyun.com/dav/backups?page=2>; rel="next"' }
        })
      )
      .mockResolvedValueOnce(new Response(page2Xml, { status: 207 }))

    const entries = await getDirectoryContents('token-123', '/backups')

    expect(fetchFromDataSpace).toHaveBeenCalledTimes(2)
    expect(fetchFromDataSpace).toHaveBeenNthCalledWith(
      1,
      `${NUTSTORE_HOST}/backups`,
      expect.objectContaining({ method: 'PROPFIND' })
    )
    expect(fetchFromDataSpace).toHaveBeenNthCalledWith(
      2,
      'https://dav.jianguoyun.com/dav/backups?page=2',
      expect.objectContaining({ method: 'PROPFIND' })
    )
    expect(entries).toEqual([
      expect.objectContaining({ filename: '/backups/folder-a', basename: 'folder-a', type: 'directory' }),
      expect.objectContaining({ filename: '/backups/folder-b', basename: 'folder-b', type: 'directory' })
    ])
  })

  it('reads lowercase link headers with multiple relations and stops when rel="next" is absent', async () => {
    const page1Xml = buildPropfindXml('/dav/backups/', [
      { href: '/dav/backups/folder-a/', name: 'folder-a', isDir: true }
    ])
    const page2Xml = buildPropfindXml('/dav/backups/', [
      {
        href: '/dav/backups/backup.zip',
        name: 'backup.zip',
        isDir: false,
        contentLength: 512,
        contentType: 'application/zip'
      }
    ])

    vi.mocked(fetchFromDataSpace)
      .mockResolvedValueOnce(
        new Response(page1Xml, {
          status: 207,
          headers: {
            link: '<https://dav.jianguoyun.com/dav/backups?page=1>; rel="prev", <https://dav.jianguoyun.com/dav/backups?page=2>; rel="next"'
          }
        })
      )
      .mockResolvedValueOnce(
        new Response(page2Xml, {
          status: 207,
          headers: { link: '<https://dav.jianguoyun.com/dav/backups?page=1>; rel="prev"' }
        })
      )

    const entries = await getDirectoryContents('token-123', 'backups')

    expect(fetchFromDataSpace).toHaveBeenCalledTimes(2)
    expect(entries).toEqual([
      expect.objectContaining({ filename: '/backups/folder-a', basename: 'folder-a', type: 'directory' }),
      expect.objectContaining({
        filename: '/backups/backup.zip',
        basename: 'backup.zip',
        type: 'file',
        size: 512,
        mime: 'application/zip'
      })
    ])
  })

  it('returns entries from a single page when no Link header is present', async () => {
    const singlePageXml = buildPropfindXml('/dav/backups/', [
      { href: '/dav/backups/only-folder/', name: 'only-folder', isDir: true }
    ])

    vi.mocked(fetchFromDataSpace).mockResolvedValueOnce(new Response(singlePageXml, { status: 207 }))

    const entries = await getDirectoryContents('token-123', '/backups')

    expect(fetchFromDataSpace).toHaveBeenCalledTimes(1)
    expect(entries).toEqual([
      expect.objectContaining({ filename: '/backups/only-folder', basename: 'only-folder', type: 'directory' })
    ])
  })
})
