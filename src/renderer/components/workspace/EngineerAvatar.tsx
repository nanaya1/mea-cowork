import { useEffect, useState } from 'react'

import { CatalogAvatar, type CatalogAvatarProps } from '@renderer/components/resourceCatalog/CatalogCard'
import { ipcApi } from '@renderer/ipc'

export function EngineerAvatar({
  fileCode,
  ...props
}: CatalogAvatarProps & { fileCode?: string | null; detail?: boolean }) {
  const [image, setImage] = useState<{ code: string; url: string | null }>()
  useEffect(() => {
    if (!fileCode) return
    let current = true
    void ipcApi.request('enterprise.engineers.icon', { fileCode }).then(
      (url) => {
        if (current) setImage({ code: fileCode, url })
      },
      () => {
        if (current) setImage({ code: fileCode, url: null })
      }
    )
    return () => {
      current = false
    }
  }, [fileCode])
  return <CatalogAvatar {...props} iconUrl={image?.code === fileCode ? image?.url : undefined} />
}
