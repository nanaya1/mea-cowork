import { useCallback, useEffect, useRef, useState } from 'react'

import { Tooltip } from '@cherrystudio/ui'

export function CatalogTags({ items }: { items: { code: string; name: string }[] }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [visibleCount, setVisibleCount] = useState(items.length)

  const measure = useCallback(() => {
    const container = containerRef.current
    const measureRow = measureRef.current
    if (!container || !measureRow) return

    const tags = Array.from(measureRow.children) as HTMLElement[]
    const availableWidth = container.clientWidth
    if (!availableWidth) return
    const gap = 4
    const widths = tags.map((tag) => tag.offsetWidth)
    const totalWidth = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * gap
    if (totalWidth <= availableWidth) {
      setVisibleCount(items.length)
      return
    }

    let nextVisibleCount = 0
    let usedWidth = 0
    for (let index = 0; index < widths.length; index += 1) {
      const remainingCount = items.length - index
      const overflowWidth = Math.max(32, 24 + String(remainingCount).length * 8)
      const nextWidth = usedWidth + (index > 0 ? gap : 0) + widths[index] + gap + overflowWidth
      if (nextWidth > availableWidth) break
      usedWidth += (index > 0 ? gap : 0) + widths[index]
      nextVisibleCount = index + 1
    }
    // 单个超长标签放不下时强制展示第 1 个（标签本体限宽+省略号截断），避免整行只剩「+N」
    setVisibleCount(nextVisibleCount > 0 ? nextVisibleCount : Math.min(1, items.length))
  }, [items])

  useEffect(() => {
    measure()
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [measure])

  const hiddenItems = items.slice(visibleCount)

  return (
    <div ref={containerRef} className="relative mt-1 min-h-5 min-w-0 overflow-visible">
      <div
        ref={measureRef}
        aria-hidden
        className="pointer-events-none absolute flex w-full gap-1 overflow-hidden opacity-0">
        {/* 与可见行同构：限宽 + 截断，保证测量宽度与实际渲染一致 */}
        {items.map((item) => (
          <span
            key={item.code}
            className="inline-flex h-5 max-w-[160px] shrink-0 items-center whitespace-nowrap rounded bg-muted px-2 text-xs leading-none">
            <span className="truncate">{item.name}</span>
          </span>
        ))}
      </div>
      <div className="flex min-w-0 items-center gap-1">
        {items.slice(0, visibleCount).map((item, index) => (
          <span
            key={item.code}
            title={item.name}
            className={`inline-flex h-5 max-w-[160px] shrink-0 items-center whitespace-nowrap rounded bg-muted px-2 text-xs text-muted-foreground leading-none ${
              // 空间不足时允许最后一个可见标签收缩，把 +N 指示挤进可视区
              index === visibleCount - 1 && hiddenItems.length > 0 ? 'min-w-0' : ''
            }`}>
            {/* 单个 tag 限宽，超长名称省略号显示，悬停 title 查看全名 */}
            <span className="truncate">{item.name}</span>
          </span>
        ))}
        {hiddenItems.length > 0 ? (
          <Tooltip
            placement="top"
            asChild
            content={
              <div className="flex max-w-56 flex-wrap gap-1">
                {hiddenItems.map((item) => (
                  <span key={item.code}>{item.name}</span>
                ))}
              </div>
            }>
            <span
              tabIndex={0}
              className="relative z-10 inline-flex h-5 shrink-0 items-center justify-center whitespace-nowrap rounded bg-muted px-2 text-xs text-muted-foreground leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring">
              +{hiddenItems.length}
            </span>
          </Tooltip>
        ) : null}
      </div>
    </div>
  )
}
