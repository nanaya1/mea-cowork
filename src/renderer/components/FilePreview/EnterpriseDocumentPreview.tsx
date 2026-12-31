import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { PreviewSource } from '@cherrystudio/file-preview/core'
import { Preview, type PreviewResources } from '@cherrystudio/file-preview/react'
import { ipcApi } from '@renderer/ipc'

const resources: PreviewResources = {
  async readPdfResource(kind, name) {
    return (await ipcApi.request('pdfjs.resource.read', { kind, name })).content
  }
}

export default function EnterpriseDocumentPreview({
  fileName,
  url,
  base64
}: {
  fileName: string
  url?: string
  base64?: string
}) {
  const { i18n } = useTranslation()
  const source = useMemo<PreviewSource>(
    () => ({
      id: crypto.randomUUID(),
      name: fileName,
      async open(signal) {
        let bytes: Uint8Array
        if (url) {
          const response = await fetch(url, { signal, credentials: 'omit' })
          if (!response.ok) throw new Error('Document preview unavailable')
          bytes = new Uint8Array(await response.arrayBuffer())
        } else {
          if (!base64) throw new Error('Empty preview data')
          bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        }
        return {
          size: bytes.length,
          revision: this.id,
          async readRange(offset, length, readSignal) {
            readSignal?.throwIfAborted()
            return bytes.subarray(offset, offset + length)
          },
          async close() {
            bytes = new Uint8Array()
          }
        }
      }
    }),
    [fileName, base64, url]
  )
  return <Preview source={source} locale={i18n.language} resources={resources} />
}
