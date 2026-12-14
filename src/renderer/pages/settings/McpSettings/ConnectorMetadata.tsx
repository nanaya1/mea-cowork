import { CatalogTags } from '@renderer/components/resourceCatalog/CatalogTags'

interface ConnectorMetadataProps {
  type: string
  source?: string
  provider?: string
}

export function ConnectorMetadata({ type, source, provider }: ConnectorMetadataProps) {
  const items = Object.entries({ source, type, provider }).flatMap(([code, name]) => (name ? [{ code, name }] : []))
  return <CatalogTags items={items} />
}
