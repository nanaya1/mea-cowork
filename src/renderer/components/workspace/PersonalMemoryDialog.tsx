import { Brain, Download, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@cherrystudio/ui'
import { loggerService } from '@logger'
import { useAgent } from '@renderer/hooks/agent/useAgent'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { PERSONAL_MEMORY_FILES, type PersonalMemoryFileKey } from '@shared/ai/personalMemoryFiles'
import type { PersonalMemoryFile } from '@shared/ipc/schemas/agent'

export type PersonalMemoryDialogProps = {
  open: boolean
  agentId: string
  onOpenChange: (open: boolean) => void
}

const labelKey: Record<PersonalMemoryFileKey, string> = {
  preference: 'workspace.personalMemory.kind.preference',
  method: 'workspace.personalMemory.kind.method',
  term: 'workspace.personalMemory.kind.term',
  prohibition: 'workspace.personalMemory.kind.prohibition'
}

const logger = loggerService.withContext('PersonalMemoryDialog')

export function PersonalMemoryDialog({ open, agentId, onOpenChange }: PersonalMemoryDialogProps) {
  const { t } = useTranslation()
  const { agent } = useAgent(agentId)
  const [files, setFiles] = useState<PersonalMemoryFile[]>([])
  const [selectedKey, setSelectedKey] = useState<PersonalMemoryFileKey>('preference')
  const [draft, setDraft] = useState('')
  const [version, setVersion] = useState('missing')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const selected = useMemo(() => files.find((file) => file.key === selectedKey), [files, selectedKey])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const snapshot = await ipcApi.request('agent.personal_memory.read', { agentId })
      setFiles(snapshot.files)
      const file = snapshot.files.find((item) => item.key === selectedKey)
      setDraft(file?.content ?? '')
      setVersion(file?.version ?? 'missing')
    } catch (error) {
      logger.error('Failed to load personal memory files', error as Error)
      toast.error(t('agent.memory.load_failed'))
    } finally {
      setLoading(false)
    }
  }, [agentId, selectedKey, t])

  useEffect(() => {
    if (!open) return
    void load()
  }, [load, open])

  const selectFile = (key: PersonalMemoryFileKey) => {
    const file = files.find((item) => item.key === key)
    setSelectedKey(key)
    setDraft(file?.content ?? '')
    setVersion(file?.version ?? 'missing')
  }

  const save = async () => {
    setSaving(true)
    try {
      const updated = await ipcApi.request('agent.personal_memory.write', {
        agentId,
        key: selectedKey,
        content: draft,
        expectedVersion: version
      })
      setFiles((current) => current.map((file) => (file.key === selectedKey ? updated : file)))
      setVersion(updated.version)
      toast.success(t('workspace.personalMemory.saved'))
    } catch (error) {
      logger.error('Failed to save personal memory file', error as Error)
      if (String(error).includes('AGENT_PERSONAL_MEMORY_CONFLICT')) {
        toast.error(t('agent.memory.conflict'))
        await load()
      } else {
        toast.error(t('agent.memory.save_failed'))
      }
    } finally {
      setSaving(false)
    }
  }

  const exportItems = () => {
    const blob = new Blob([JSON.stringify({ engineerId: agentId, label: agent?.name, files }, null, 2)], {
      type: 'application/json'
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'MEA-Cowork-个人记忆.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid max-h-[84vh] w-[calc(100%-2.5rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-[680px]">
        <DialogHeader className="border-border-subtle border-b px-6 py-4 pr-14">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Brain className="size-5 text-primary" />
            {t('workspace.personalMemory.title')}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto px-6 py-5">
          <div className="rounded-xl bg-muted/40 px-4 py-3 text-sm leading-6">
            <p className="font-medium">{t('workspace.personalMemory.introTitle')}</p>
            <p className="text-muted-foreground">{t('workspace.personalMemory.introDescription')}</p>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-sm">{agent?.name ?? t('workspace.personalMemory.currentEngineer')}</p>
              <p className="text-muted-foreground text-xs">{t('workspace.personalMemory.engineerUsage')}</p>
            </div>
            {loading ? <span className="text-muted-foreground text-xs">{t('common.loading')}</span> : null}
          </div>
          <div className="grid min-h-[360px] grid-cols-[168px_minmax(0,1fr)] gap-4">
            <nav
              className="flex flex-col gap-1 rounded-xl border border-border-subtle bg-muted/20 p-1.5"
              aria-label={t('workspace.personalMemory.title')}>
              {PERSONAL_MEMORY_FILES.map((file) => (
                <Button
                  key={file.key}
                  type="button"
                  variant={selectedKey === file.key ? 'secondary' : 'ghost'}
                  className="h-10 justify-start rounded-lg px-3 font-normal"
                  onClick={() => selectFile(file.key)}>
                  {t(labelKey[file.key])}
                </Button>
              ))}
            </nav>
            <div className="flex min-h-0 flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="font-medium text-sm">{t(labelKey[selectedKey])}</p>
                <span className="text-muted-foreground text-xs">{selected?.name}</span>
              </div>
              <textarea
                className="min-h-0 flex-1 resize-none rounded-xl border border-input bg-background px-4 py-3 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                disabled={loading || saving}
                placeholder={t('workspace.personalMemory.placeholder')}
              />
            </div>
          </div>
        </div>
        <DialogFooter className="flex-row justify-between border-border-subtle border-t px-6 py-3">
          <Button type="button" size="sm" variant="ghost" onClick={exportItems}>
            <Download className="size-4" />
            {t('workspace.personalMemory.export')}
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <X className="size-4" />
              {t('common.close')}
            </Button>
            <Button type="button" onClick={() => void save()} disabled={loading || saving}>
              {t('workspace.personalMemory.save')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
