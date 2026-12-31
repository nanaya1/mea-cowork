import * as z from 'zod'

import { fetchFromDataSpace } from '@main/core/window/dataSpaceSession'
import { MEA_MOBILE_DOWNLOADS } from '@shared/utils/constants'

const releaseSchema = z.object({
  draft: z.literal(false).optional(),
  prerelease: z.literal(false),
  assets: z.array(z.object({ name: z.string(), browser_download_url: z.url() }))
})

export async function getAndroidDownloadUrl(getCountry: () => Promise<string>): Promise<string> {
  const repository = MEA_MOBILE_DOWNLOADS?.androidRepository
  if (!repository || !/^[\w-]+\/[\w-][\w.-]*$/.test(repository) || /^cherryhq\//i.test(repository)) {
    throw new Error('MEA Cowork mobile downloads are disabled')
  }
  const country = await getCountry()
  const inChina = country.toUpperCase() === 'CN'
  const host = inChina ? 'gitcode.com' : 'github.com'
  const endpoint = inChina
    ? `https://api.gitcode.com/api/v5/repos/${repository}/releases/latest`
    : `https://api.github.com/repos/${repository}/releases/latest`
  const response = await fetchFromDataSpace(endpoint, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) {
    throw new Error(`Mobile release request failed with HTTP ${response.status}`)
  }

  const release = releaseSchema.parse(await response.json())
  const apk = release.assets.find((asset) => asset.name.endsWith('-android.apk'))
  if (!apk) {
    throw new Error('Mobile release has no Android APK')
  }

  const url = new URL(apk.browser_download_url)
  if (
    url.origin !== `https://${host}` ||
    url.username ||
    url.password ||
    !url.pathname.startsWith(`/${repository}/releases/download/`) ||
    !url.pathname.endsWith('.apk')
  ) {
    throw new Error('Mobile release has an invalid Android download URL')
  }

  return apk.browser_download_url
}
