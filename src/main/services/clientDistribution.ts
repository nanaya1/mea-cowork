import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'

import * as z from 'zod'

const positive = z.number().int().positive()
const policy = z.object({
  channel: z.literal('stable'),
  platform: z.string(),
  arch: z.string(),
  serverInstanceId: z.string().trim().min(1),
  currentVersionCode: positive,
  available: z.boolean(),
  updateMode: z.enum(['NONE', 'AHEAD', 'OPTIONAL', 'REQUIRED']).nullish(),
  minSupportedVersionCode: z.number().int().nonnegative().nullish(),
  latest: z
    .object({
      versionCode: positive,
      versionName: z.string().trim().min(1).max(50),
      releaseNotes: z.string().max(10000),
      defaultPackageId: positive,
      packages: z.array(
        z.object({
          id: positive,
          platform: z.string(),
          arch: z.string(),
          packageType: z.string(),
          fileSize: positive,
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
          downloadPath: z.string()
        })
      )
    })
    .nullish()
})
export function parsePolicy(raw: unknown, platform: string, arch: string, code: number) {
  const data = policy.parse(z.object({ code: z.literal(200), data: z.unknown() }).parse(raw).data)
  const { latest, updateMode: mode, minSupportedVersionCode: min, serverInstanceId: instance } = data
  if (data.platform !== platform || data.arch !== arch || data.currentVersionCode !== code) throw Error('target')
  if (!data.available && !latest && !mode) return { instance, message: '该平台暂未发布版本' }
  if (!data.available || !latest || min == null || min > latest.versionCode) throw Error('policy')
  const expected =
    code > latest.versionCode ? 'AHEAD' : code === latest.versionCode ? 'NONE' : code < min ? 'REQUIRED' : 'OPTIONAL'
  if (mode !== expected) throw Error('mode')
  if (mode === 'NONE' || mode === 'AHEAD')
    return { instance, message: mode === 'NONE' ? '已是最新版本' : '当前版本高于分发版本，无需降级' }
  const matches = latest.packages.filter((p) => p.id === latest.defaultPackageId)
  const pkg = matches[0]
  if (
    matches.length !== 1 ||
    !pkg ||
    pkg.platform !== platform ||
    pkg.arch !== arch ||
    !(platform === 'windows' ? ['exe', 'msi'] : ['dmg', 'pkg']).includes(pkg.packageType) ||
    pkg.downloadPath !== 'api/v1/client/version/download?packageId=' + pkg.id
  )
    throw Error('package')
  const target = JSON.stringify([
    instance,
    latest.versionName,
    latest.versionCode,
    pkg.id,
    pkg.sha256,
    pkg.fileSize,
    pkg.packageType
  ])
  return {
    instance,
    required: mode === 'REQUIRED',
    pkg,
    target,
    version: latest.versionName,
    notes: latest.releaseNotes
  }
}

export async function transferPackage(
  response: Response,
  file: string,
  size: number,
  digest: string,
  signal: AbortSignal,
  progress: (bytes: number) => void
) {
  if (
    response.status !== 200 ||
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream' ||
    Number(response.headers.get('content-length')) !== size ||
    !response.body
  )
    throw Error('response')
  const hash = createHash('sha256')
  let received = 0
  const body = response.body
  async function* chunks() {
    const reader = body.getReader()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        received += value.byteLength
        if (received > size) throw Error('oversize')
        hash.update(value)
        progress(received)
        yield value
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
  }
  await pipeline(chunks(), createWriteStream(file, { flags: 'wx', mode: 0o600 }), { signal })
  if (received !== size || hash.digest('hex') !== digest) throw Error('integrity')
}
