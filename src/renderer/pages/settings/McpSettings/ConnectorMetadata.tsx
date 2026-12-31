import { CatalogTags } from '@renderer/components/resourceCatalog/CatalogTags'

interface ConnectorMetadataProps {
  source?: string
  provider?: string
}

export function ConnectorMetadata({ source, provider }: ConnectorMetadataProps) {
  const items = Object.entries({ source, provider }).flatMap(([code, name]) => (name ? [{ code, name }] : []))
  return items.length > 0 ? <CatalogTags items={items} /> : null
}
