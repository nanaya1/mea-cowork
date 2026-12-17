/**
 * In-memory binary media served to renderers over the `meacowork-media://` scheme.
 * This barrel is the module's only public door.
 */
export { MediaProtocolService } from './MediaProtocolService'
export { MEACOWORK_MEDIA_SCHEME_DECLARATION } from './registerSchemes'
export { MEACOWORK_MEDIA_SCHEME, MediaKind } from './types'
