// MEA:media-protocol Only live, in-memory media uses this scheme.
export const MEACOWORK_MEDIA_SCHEME = 'meacowork-media'

/**
 * Media kind — the URL host segment (`meacowork-media://<kind>/<id>`).
 * One scheme carries every kind so adding a kind never touches preboot:
 * `protocol.registerSchemesAsPrivileged` may only be called once per process.
 */
export const MediaKind = {
  Image: 'image',
  Audio: 'audio'
} as const

export type MediaKind = (typeof MediaKind)[keyof typeof MediaKind]

export const MEDIA_KINDS = new Set<string>(Object.values(MediaKind))

/** In-memory media entry served by the protocol handler. */
export interface MediaEntry {
  data: Buffer
  mimeType: string
  access?: { webContentsId: number }
}
