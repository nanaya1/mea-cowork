import { useEffect, useEffectEvent, useRef, useState } from 'react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Divider,
  ScrollArea
} from '@cherrystudio/ui'
import { usePreference } from '@data/hooks/usePreference'
import { ipcApi, useIpcOn } from '@renderer/ipc'
import type { UpdateCommand, UpdateState } from '@shared/types/clientUpdate'

import { ClientUpdateProgress, downloadPercent } from './ClientUpdateProgress'
import { ReleaseNotes } from './ReleaseNotes'

// MEA:manual-update-download Keep update controls available before sign-in.
export function ClientUpdateDialog() {
  const [state, setState] = useState<UpdateState>()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  const [poll, setPoll] = usePreference('app.dist.auto_update.enabled')
  const seen = useRef('')
  const readySeen = useRef('')
  const [saving, setSaving] = useState(false)
  const [maySave, setMaySave] = useState(false)
  const started = useRef(false)
  const lastRequired = useRef(false)
  const lastRevision = useRef(-1)
  const accept = (next: UpdateState) => {
    if (next.revision < lastRevision.current) return
    lastRevision.current = next.revision
    lastRequired.current = next.required
    setState(next)
    if (!next.required && started.current && next.phase !== 'checking') setMaySave(true)
    if (!next.required) setSaving(false)
    if (next.required || (!next.automatic && next.phase === 'checking')) setOpen(true)
    if (next.phase === 'ready' && next.target && next.target !== readySeen.current && !next.reminderDismissed) {
      readySeen.current = next.target
      setError(false)
      setOpen(true)
    }
    if (next.phase === 'available' && next.target !== seen.current && !next.message && !next.reminderDismissed) {
      seen.current = next.target
      if (!next.automatic || poll) setOpen(true)
    }
  }
  useIpcOn('app.client_update.changed', accept)
  async function run(command: UpdateCommand) {
    setError(false)
    try {
      accept(await ipcApi.request('app.client_update', command))
    } catch {
      setError(true)
    }
  }
  function closeReminder() {
    if (state?.required) return
    setOpen(false)
    if (state?.target && state.phase !== 'downloading') {
      void run({ action: state.phase === 'ready' ? 'dismiss_ready' : 'dismiss', target: state.target })
    }
  }
  const request = useEffectEvent(run)
  useEffect(() => {
    if (!saving) return
    const timer = setTimeout(() => setSaving(false), 5 * 60 * 1000)
    return () => clearTimeout(timer)
  }, [saving])
  useEffect(() => {
    const show = () => {
      setOpen(true)
      setSaving(false)
    }
    const check = () => {
      show()
      void request({ action: 'check' })
    }
    window.addEventListener('mea-open-update', show)
    window.addEventListener('mea-check-update', check)
    void request({ action: 'startup' }).then(() => {
      started.current = true
      if (!lastRequired.current) setMaySave(true)
    })
    const interval = setInterval(() => void request({ action: 'poll' }), 6 * 60 * 60 * 1000)
    return () => {
      window.removeEventListener('mea-open-update', show)
      window.removeEventListener('mea-check-update', check)
      clearInterval(interval)
    }
  }, [])
  const phase = state?.phase
  const downloading = phase === 'downloading'
  const required = state?.required
  const busy = downloading || phase === 'checking' || phase === 'installing'
  return (
    <>
      {saving && (
        <Button className="nodrag fixed right-5 bottom-5 z-[9999]" onClick={() => setSaving(false)}>
          返回更新 · 请在 5 分钟内保存工作
        </Button>
      )}
      <Dialog
        open={open && !saving}
        onOpenChange={(visible) => {
          if (!visible) closeReminder()
        }}>
        <DialogContent
          data-client-update=""
          showCloseButton={!required}
          closeLabel="关闭更新提示"
          closeOnOverlayClick={!required}
          onEscapeKeyDown={(event) => {
            if (required) event.preventDefault()
          }}
          className="nodrag max-h-[calc(100dvh-2rem)] grid-rows-[auto_auto_minmax(0,1fr)_auto_auto] sm:max-w-[720px]">
          <DialogHeader className="pr-8">
            <DialogTitle>{required ? '必须更新雪浪工匠' : '更新提示'}</DialogTitle>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {required && '当前版本低于最低支持版本，请保存工作并更新。'}
              {updateSummary(state)}
            </p>
          </DialogHeader>
          <Divider className="my-0" />
          <ScrollArea
            contentProps={{ className: 'pr-2' }}
            viewportProps={{ className: 'overflow-x-hidden' }}
            className="min-h-0 max-h-96">
            <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
              {error && <p role="alert">请求失败，请重试。</p>}
              {state?.message && (phase === 'ready' || phase === 'installing' || phase === 'available') && (
                <p>{state.message}</p>
              )}
              {state?.target && phase !== 'checking' && <ReleaseNotes content={state.notes.trim() || '暂无更新说明'} />}
              {phase !== 'ready' && (
                <div className="space-y-2 text-sm text-muted-foreground">
                  <label className="block">
                    <input type="checkbox" checked={poll} onChange={(e) => setPoll(e.target.checked)} /> 每 6
                    小时检查更新（启动时始终检查版本要求）
                  </label>
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={!!state?.autoDownload}
                      disabled={!poll || busy || !state || phase === 'error'}
                      onChange={(e) => void run({ action: 'autoDownload', enabled: e.target.checked })}
                    />{' '}
                    自动下载安装包
                  </label>
                </div>
              )}
            </div>
          </ScrollArea>
          <Divider className="my-0" />
          <DialogFooter className="flex-wrap">
            {downloading && state && <ClientUpdateProgress percent={downloadPercent(state)} />}
            {required && maySave && (
              <Button
                variant="outline"
                onClick={() => {
                  setMaySave(false)
                  setSaving(true)
                }}>
                先保存工作（5 分钟）
              </Button>
            )}
            {!required && (
              <Button variant="outline" onClick={closeReminder}>
                {downloading ? '后台下载' : phase === 'ready' ? '稍后' : '关闭'}
              </Button>
            )}
            {downloading && (
              <Button variant="outline" onClick={() => void run({ action: 'cancel' })}>
                取消下载
              </Button>
            )}
            {phase === 'installing' && (
              <Button variant="outline" onClick={() => void run({ action: 'stop_waiting' })}>
                停止等待
              </Button>
            )}
            {!busy && (phase !== 'ready' || required) && (
              <Button variant="outline" onClick={() => void run({ action: 'check' })}>
                重新检查
              </Button>
            )}
            {state && (phase === 'available' || phase === 'ready') && (
              <Button
                variant={phase === 'ready' && state.installer !== 'dmg' ? 'ghost' : 'default'}
                onClick={() => void run({ action: phase === 'ready' ? 'reveal' : 'download', target: state.target })}>
                {phase === 'ready' ? '打开所在文件夹' : '下载更新'}
              </Button>
            )}
            {state && phase === 'ready' && state.installer !== 'dmg' && (
              <Button onClick={() => void run({ action: 'install', target: state.target })}>立即安装</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function updateSummary(state?: UpdateState) {
  if (!state || state.phase === 'checking') return '正在检查更新…'
  if (state.phase === 'ready') {
    return state.installer === 'dmg'
      ? `版本 ${state.version} 已下载，请打开所在文件夹手动安装。`
      : `发现新版本 ${state.version}，是否立即安装？`
  }
  if (state.phase === 'installing') return '正在等待系统安装器完成安装…'
  if (!state.target || state.phase === 'error') return state.message
  const action = state.phase === 'downloading' ? '正在下载' : '发现新版本'
  return `${action} ${state.version} · ${(state.size / 1048576).toFixed(1)} MB`
}
