import { Brain, Download, Plus, Power, Trash2, UserRound, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Switch
} from '@cherrystudio/ui'
import { preferenceService } from '@renderer/data/PreferenceService'
import { useAgent, useAgents } from '@renderer/hooks/agent/useAgent'
import { toast } from '@renderer/services/toast'
import {
  EMPTY_PERSONAL_MEMORY_STORE,
  PERSONAL_MEMORY_MAX_TEXT_LENGTH,
  clonePersonalMemoryStore,
  isEngineerAgentConfiguration,
  normalizePersonalMemoryStore
} from '@shared/ai/personalMemory'
import {
  PERSONAL_MEMORY_KINDS,
  type PersonalMemoryKind,
  type PersonalMemoryRecord,
  type PersonalMemoryStore
} from '@shared/data/preference/preferenceTypes'

type PersonalMemoryScope = 'global' | string

const KIND_LABEL_KEYS: Record<PersonalMemoryKind, string> = {
  preference: 'workspace.personalMemory.kind.preference',
  method: 'workspace.personalMemory.kind.method',
  term: 'workspace.personalMemory.kind.term',
  prohibition: 'workspace.personalMemory.kind.prohibition'
}

export type PersonalMemoryDialogProps = {
  open: boolean
  agentId?: string
  onOpenChange: (open: boolean) => void
}

export function PersonalMemoryDialog({ open, agentId, onOpenChange }: PersonalMemoryDialogProps) {
  const { t } = useTranslation()
  const { agent } = useAgent(agentId ?? null)
  const { agents } = useAgents({ enabled: !agentId })
  const [store, setStore] = useState<PersonalMemoryStore>(EMPTY_PERSONAL_MEMORY_STORE)
  const [scope, setScope] = useState<PersonalMemoryScope>(agentId ?? 'global')
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState(false)
  const [kind, setKind] = useState<PersonalMemoryKind>('preference')
  const [draft, setDraft] = useState('')
  const [pendingDelete, setPendingDelete] = useState<PersonalMemoryRecord | null>(null)
  const [clearOpen, setClearOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    setScope(agentId ?? 'global')
    setAdding(false)
    setDraft('')
    setLoading(true)
    void preferenceService
      .get('agent.personal_memory.store')
      .then((value) => setStore(normalizePersonalMemoryStore(value)))
      .catch(() => {
        setStore(normalizePersonalMemoryStore(undefined))
        toast.error(t('common.error'))
      })
      .finally(() => setLoading(false))
  }, [agentId, open, t])

  const currentItems = useMemo(() => {
    if (scope === 'global') return store.global
    return store.engineers[scope]?.items ?? []
  }, [scope, store])
  const engineerOptions = useMemo(
    () =>
      agentId
        ? agent
          ? [agent]
          : []
        : agents.filter((candidate) => isEngineerAgentConfiguration(candidate.configuration)),
    [agent, agentId, agents]
  )
  const engineerScope = scope === 'global' ? undefined : store.engineers[scope]
  const targetLabel =
    scope === 'global'
      ? t('workspace.personalMemory.global')
      : (engineerOptions.find((candidate) => candidate.id === scope)?.name ??
        t('workspace.personalMemory.currentEngineer'))
  const kindLabel = (value: PersonalMemoryKind) => t(KIND_LABEL_KEYS[value])
  const selectScope = (nextScope: PersonalMemoryScope) => {
    setScope(nextScope)
    setAdding(false)
    setDraft('')
  }

  const persist = async (next: PersonalMemoryStore, message?: string) => {
    setStore(next)
    try {
      await preferenceService.set('agent.personal_memory.store', next)
      if (message) toast.success(message)
    } catch {
      toast.error(t('common.error'))
      const latest = await preferenceService.get('agent.personal_memory.store').catch(() => EMPTY_PERSONAL_MEMORY_STORE)
      setStore(normalizePersonalMemoryStore(latest))
    }
  }

  const updateScope = (updater: (items: PersonalMemoryRecord[]) => PersonalMemoryRecord[]) => {
    const next = clonePersonalMemoryStore(store)
    if (scope === 'global') next.global = updater(next.global)
    else {
      next.engineers[scope] ??= { useGlobal: true, items: [] }
      next.engineers[scope].items = updater(next.engineers[scope].items)
    }
    return next
  }

  const saveMemory = async () => {
    const text = draft.trim()
    if (!text) {
      toast.error(t('workspace.personalMemory.enterContent'))
      return
    }
    if (text.length > PERSONAL_MEMORY_MAX_TEXT_LENGTH) {
      toast.error(t('workspace.personalMemory.contentTooLong'))
      return
    }
    const now = new Date().toISOString()
    const item: PersonalMemoryRecord = {
      id: crypto.randomUUID(),
      engineerId: scope === 'global' ? null : scope,
      kind,
      text,
      enabled: true,
      source: 'user',
      createdAt: now,
      updatedAt: now
    }
    await persist(
      updateScope((items) => [item, ...items]),
      t('workspace.personalMemory.saved')
    )
    setAdding(false)
    setDraft('')
  }

  const toggleGlobal = async (checked: boolean) => {
    if (scope === 'global') return
    const next = clonePersonalMemoryStore(store)
    next.engineers[scope] ??= { useGlobal: true, items: [] }
    next.engineers[scope].useGlobal = checked
    await persist(
      next,
      checked ? t('workspace.personalMemory.globalEnabled') : t('workspace.personalMemory.globalDisabled')
    )
  }

  const toggleItem = async (item: PersonalMemoryRecord) => {
    await persist(
      updateScope((items) =>
        items.map((current) =>
          current.id === item.id
            ? { ...current, enabled: !current.enabled, updatedAt: new Date().toISOString() }
            : current
        )
      ),
      item.enabled ? t('workspace.personalMemory.paused') : t('workspace.personalMemory.enabled')
    )
  }

  const removeItem = async () => {
    if (!pendingDelete) return
    await persist(
      updateScope((items) => items.filter((item) => item.id !== pendingDelete.id)),
      t('workspace.personalMemory.deleted')
    )
    setPendingDelete(null)
  }

  const clearItems = async () => {
    await persist(
      updateScope(() => []),
      t('workspace.personalMemory.cleared')
    )
    setClearOpen(false)
  }

  const exportItems = () => {
    const blob = new Blob([JSON.stringify({ scope, label: targetLabel, items: currentItems }, null, 2)], {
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
    <>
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
            {!agentId && engineerOptions.length ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={scope === 'global' ? 'default' : 'outline'}
                  onClick={() => selectScope('global')}>
                  <UserRound className="size-4" />
                  {t('workspace.personalMemory.global')}
                </Button>
                {engineerOptions.map((engineer) => (
                  <Button
                    key={engineer.id}
                    type="button"
                    size="sm"
                    variant={scope === engineer.id ? 'default' : 'outline'}
                    onClick={() => selectScope(engineer.id)}>
                    {engineer.name}
                    {t('workspace.personalMemory.engineerSuffix')}
                  </Button>
                ))}
              </div>
            ) : null}
            {scope !== 'global' ? (
              <div className="flex items-center justify-between rounded-xl border border-border-subtle px-4 py-3">
                <div>
                  <p className="font-medium text-sm">{t('workspace.personalMemory.inheritGlobal')}</p>
                  <p className="text-muted-foreground text-xs">
                    {t('workspace.personalMemory.inheritGlobalDescription')}
                  </p>
                </div>
                <Switch
                  checked={engineerScope?.useGlobal !== false}
                  onCheckedChange={(checked) => void toggleGlobal(checked)}
                />
              </div>
            ) : null}
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-sm">{targetLabel}</p>
                <p className="text-muted-foreground text-xs">
                  {scope === 'global'
                    ? t('workspace.personalMemory.globalUsage')
                    : t('workspace.personalMemory.engineerUsage')}
                </p>
              </div>
              {!adding ? (
                <Button type="button" size="sm" onClick={() => setAdding(true)}>
                  <Plus className="size-4" />
                  {t('workspace.personalMemory.add')}
                </Button>
              ) : null}
            </div>
            {adding ? (
              <div className="space-y-3 rounded-xl border border-border-subtle p-4">
                <select
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as PersonalMemoryKind)}>
                  {PERSONAL_MEMORY_KINDS.map((value) => (
                    <option key={value} value={value}>
                      {kindLabel(value)}
                    </option>
                  ))}
                </select>
                <textarea
                  className="min-h-24 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  maxLength={PERSONAL_MEMORY_MAX_TEXT_LENGTH}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={t('workspace.personalMemory.placeholder')}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setAdding(false)
                      setDraft('')
                    }}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="button" onClick={() => void saveMemory()}>
                    {t('workspace.personalMemory.save')}
                  </Button>
                </div>
              </div>
            ) : null}
            {loading ? (
              <p className="py-10 text-center text-muted-foreground text-sm">{t('common.loading')}</p>
            ) : currentItems.length ? (
              <div className="space-y-2">
                {currentItems.map((item) => (
                  <article
                    key={item.id}
                    className={
                      'rounded-xl border border-border-subtle px-4 py-3 ' + (item.enabled ? '' : 'opacity-60')
                    }>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                        {kindLabel(item.kind)}
                      </span>
                      <span className="text-muted-foreground">{t('workspace.personalMemory.userConfirmed')}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{item.text}</p>
                    <div className="mt-2 flex justify-end gap-1">
                      <Button type="button" size="sm" variant="ghost" onClick={() => void toggleItem(item)}>
                        <Power className="size-3.5" />
                        {item.enabled ? t('workspace.personalMemory.pause') : t('workspace.personalMemory.enable')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setPendingDelete(item)}>
                        <Trash2 className="size-3.5" />
                        {t('common.delete')}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-border-subtle border-dashed px-4 py-10 text-center">
                <p className="font-medium text-sm">{t('workspace.personalMemory.emptyTitle')}</p>
                <p className="mt-1 text-muted-foreground text-xs">{t('workspace.personalMemory.emptyDescription')}</p>
              </div>
            )}
          </div>
          <DialogFooter className="flex-row justify-between border-border-subtle border-t px-6 py-3">
            <div className="flex gap-1">
              <Button type="button" size="sm" variant="ghost" onClick={exportItems}>
                <Download className="size-4" />
                {t('workspace.personalMemory.export')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={!currentItems.length}
                onClick={() => setClearOpen(true)}>
                <Trash2 className="size-4" />
                {t('workspace.personalMemory.clear')}
              </Button>
            </div>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <X className="size-4" />
              {t('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(nextOpen) => !nextOpen && setPendingDelete(null)}
        title={t('workspace.personalMemory.deleteTitle')}
        description={t('workspace.personalMemory.deleteDescription')}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        destructive
        onConfirm={() => void removeItem()}
      />
      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={t('workspace.personalMemory.clearTitle')}
        description={t('workspace.personalMemory.clearDescription', { label: targetLabel })}
        confirmText={t('workspace.personalMemory.confirmClear')}
        cancelText={t('common.cancel')}
        destructive
        onConfirm={() => void clearItems()}
      />
    </>
  )
}
