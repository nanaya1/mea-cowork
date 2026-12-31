import { LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Switch } from '@cherrystudio/ui'
import { CatalogPreviewCard } from '@renderer/components/resourceCatalog/CatalogCard'
import { CatalogDetailDialog } from '@renderer/components/resourceCatalog/CatalogDetailDialog'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import type { ExternalKnowledgeConnectorItem } from '@shared/ipc/schemas/enterprise'

/** MEA:external-knowledge-connectors 仅标签激活时挂载，每次进入读取一次，离开不停止已有连接 */
export default function ExternalKnowledgeConnectorList({ visit, search = '' }: { visit: number; search?: string }) {
  const { t } = useTranslation()
  const [items, setItems] = useState<ExternalKnowledgeConnectorItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState<Set<string>>(() => new Set())
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selected = items.find((item) => item.resourceKey === selectedKey)
  const generation = useRef(0)

  useEffect(() => {
    const request = ++generation.current
    setLoading(true)
    setError(false)
    setBusy(new Set())
    void ipcApi
      .request('enterprise.knowledge_connectors.list')
      .then(
        ({ connectors }) => {
          if (generation.current === request) setItems(connectors)
        },
        () => {
          if (generation.current === request) setError(true)
        }
      )
      .finally(() => {
        if (generation.current === request) setLoading(false)
      })
    return () => {
      generation.current += 1
    }
  }, [visit])

  const toggle = async (item: ExternalKnowledgeConnectorItem, active: boolean) => {
    const request = generation.current
    setBusy((current) => new Set(current).add(item.resourceKey))
    try {
      const updated = await ipcApi.request('enterprise.knowledge_connectors.set_active', {
        resourceKey: item.resourceKey,
        active
      })
      if (generation.current === request)
        setItems((current) => current.map((entry) => (entry.resourceKey === updated.resourceKey ? updated : entry)))
    } catch {
      if (generation.current === request) {
        setItems((current) =>
          current.map((entry) => (entry.resourceKey === item.resourceKey ? { ...entry, isActive: false } : entry))
        )
        toast.error(t('settings.mcp.externalKnowledge.operationError'))
      }
    } finally {
      if (generation.current === request)
        setBusy((current) => {
          const next = new Set(current)
          next.delete(item.resourceKey)
          return next
        })
    }
  }

  if (loading)
    return (
      <div role="status" className="py-10 text-center text-muted-foreground text-sm">
        {t('common.loading')}
      </div>
    )
  if (error)
    return (
      <div role="alert" className="py-10 text-center text-muted-foreground text-sm">
        {t('settings.mcp.externalKnowledge.loadError')}
      </div>
    )
  const keyword = search.trim().toLowerCase()
  const visibleItems = items.filter((item) =>
    [item.name, item.description].some((value) => value?.toLowerCase().includes(keyword))
  )
  if (items.length === 0)
    return (
      <div className="py-10 text-center text-muted-foreground text-sm">{t('settings.mcp.externalKnowledge.empty')}</div>
    )

  if (visibleItems.length === 0)
    return (
      <div className="py-10 text-center text-muted-foreground text-sm">{t('library.empty_state.no_match_title')}</div>
    )

  return (
    <>
      <div className="grid @[1120px]/mcp-discover:grid-cols-4 @[560px]/mcp-discover:grid-cols-2 @[840px]/mcp-discover:grid-cols-3 grid-cols-1 gap-3">
        {visibleItems.map((item) => (
          <CatalogPreviewCard
            key={item.resourceKey}
            avatar={{ name: item.name, colorKey: item.resourceKey }}
            description={item.description || t('settings.mcp.noDescriptionAvailable')}
            metadata={
              <Badge variant="outline" className="max-w-full truncate">
                {item.kind}
              </Badge>
            }
            onOpen={() => setSelectedKey(item.resourceKey)}
            actions={
              <div className="flex items-center gap-2">
                {busy.has(item.resourceKey) && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
                <span className="text-muted-foreground text-xs">
                  {t(item.isActive ? 'common.enabled' : 'library.config.tools.inactive_badge')}
                </span>
                <Switch
                  checked={item.isActive}
                  disabled={busy.has(item.resourceKey)}
                  aria-label={t('settings.mcp.externalKnowledge.toggle', { name: item.name })}
                  onCheckedChange={(active) => void toggle(item, active)}
                />
              </div>
            }
          />
        ))}
      </div>
      {selected && (
        <CatalogDetailDialog
          name={selected.name}
          avatar={{ name: selected.name, colorKey: selected.resourceKey }}
          description={selected.description}
          fields={[
            [t('settings.mcp.type'), selected.kind],
            [
              t('settings.mcp.connector.status'),
              t(selected.isActive ? 'common.enabled' : 'library.config.tools.inactive_badge')
            ]
          ]}
          actions={null}
          onClose={() => setSelectedKey(null)}
        />
      )}
    </>
  )
}
