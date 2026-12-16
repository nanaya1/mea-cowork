import { CircleArrowUp, LoaderCircle, RotateCw } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import { Button, Tooltip } from '@cherrystudio/ui'
import { ipcApi, useIpcOn } from '@renderer/ipc'
import type { UpdateState } from '@shared/types/clientUpdate'

import { ClientUpdateProgress, downloadPercent } from './ClientUpdateProgress'

// MEA:manual-update-download Restore the current state without starting another check.
export function ClientUpdateButton({
  placement = 'bottom',
  fallback = null
}: {
  fallback?: ReactNode
  placement?: 'top' | 'right' | 'bottom' | 'left'
}) {
  const [state, setState] = useState<UpdateState>()
  const accept = (next: UpdateState) =>
    setState((current) => (current && current.revision >= next.revision ? current : next))
  useIpcOn('app.client_update.changed', accept)
  useEffect(() => {
    void ipcApi
      .request('app.client_update', { action: 'status' })
      .then(accept)
      .catch(() => {
        // A later update broadcast can still populate the button.
      })
  }, [])
  if (!state?.target || state.phase === 'idle' || state.phase === 'current') return fallback
  const percent = downloadPercent(state)
  let label = '发现新版本 ' + state.version
  let Icon = CircleArrowUp
  switch (state.phase) {
    case 'downloading':
      label = `正在下载 ${percent}%`
      break
    case 'checking':
      label = '正在检查更新'
      Icon = LoaderCircle
      break
    case 'installing':
      label = '查看安装进度'
      Icon = LoaderCircle
      break
    case 'ready':
      label = state.installer === 'dmg' ? '下载完成，查看安装包' : '更新已就绪，点击查看安装选项'
      break
    case 'error':
      label = '更新失败，点击查看并重试'
      Icon = RotateCw
      break
  }
  return (
    <Tooltip content={label} placement={placement} delay={800}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label}
        onClick={() => window.dispatchEvent(new Event('mea-open-update'))}
        className="nodrag flex size-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-accent">
        {state.phase === 'downloading' ? (
          <ClientUpdateProgress percent={percent} ring />
        ) : (
          <Icon
            className={
              Icon === LoaderCircle
                ? 'lucide-custom size-[18px] animate-spin text-success'
                : 'lucide-custom size-[18px] text-success'
            }
            strokeWidth={1.8}
          />
        )}
      </Button>
    </Tooltip>
  )
}
