import { useCallback, useEffect, useState } from 'react'

import { ipcApi } from '@renderer/ipc'
import { EVENT_NAMES, EventEmitter } from '@renderer/services/EventService'
import type {
  EngineerCard,
  EngineerDetail,
  EngineerListQuery,
  EngineerLocalProfile,
  EngineerPreflightResult,
  EngineerRecruitResult
} from '@shared/data/types/officialEngineer'
import { IpcError } from '@shared/ipc/errors/IpcError'

export function useOfficialEngineers(query: EngineerListQuery = {}) {
  const [items, setItems] = useState<EngineerCard[]>([])
  const [profiles, setProfiles] = useState<EngineerLocalProfile[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [errorKind, setErrorKind] = useState<'auth' | 'rate_limit' | 'network' | 'server' | 'unknown'>('unknown')

  const refreshMarket = useCallback(async () => {
    setLoading(true)
    setError(null)
    setErrorKind('unknown')
    try {
      const result = await ipcApi.request('enterprise.engineers.list', query)
      setItems(result.items)
      setTotal(result.total)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      if (cause instanceof IpcError) {
        const kind = cause.code.replace('PERSONAL_RESOURCE_', '').toLowerCase()
        if (kind === 'auth' || kind === 'rate_limit' || kind === 'network' || kind === 'server') {
          setErrorKind(kind)
        }
      }
    } finally {
      setLoading(false)
    }
  }, [query])

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    setErrorKind('unknown')
    try {
      const result = await ipcApi.request('enterprise.engineers.list', query)
      setItems(result.items)
      setProfiles(result.profiles)
      setTotal(result.total)
      if (result.profiles.length > 0) {
        try {
          const updates = await ipcApi.request('enterprise.engineers.check_updates')
          const updateById = new Map(updates.items.map((item) => [item.id, item]))
          setProfiles((current) =>
            current.map((profile) => {
              const update = updateById.get(profile.officialId)
              return update
                ? {
                    ...profile,
                    latestVersion: update.latestVersion ?? profile.currentVersion,
                    updateAvailable: update.updateAvailable,
                    marketStatus: update.marketStatus
                  }
                : profile
            })
          )
        } catch {
          // 目录展示不依赖版本检查，服务端暂不可用时保留已加载的目录和本地状态。
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      if (cause instanceof IpcError) {
        const kind = cause.code.replace('PERSONAL_RESOURCE_', '').toLowerCase()
        if (kind === 'auth' || kind === 'rate_limit' || kind === 'network' || kind === 'server') {
          setErrorKind(kind)
        }
      }
      try {
        setProfiles(await ipcApi.request('enterprise.engineers.mine'))
      } catch {
        // 没有本地工程师时，继续保留市场接口的原始错误。
      }
    } finally {
      setLoading(false)
    }
  }, [query])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    return EventEmitter.on(EVENT_NAMES.ENGINEERS_CHANGED, () => {
      void refresh()
    })
  }, [refresh])

  const detail = useCallback(
    (id: number): Promise<EngineerDetail> => ipcApi.request('enterprise.engineers.detail', { id }),
    []
  )

  const recruit = useCallback(
    async (item: Pick<EngineerCard, 'id' | 'version' | 'contentHash'>): Promise<EngineerRecruitResult> => {
      const result = await ipcApi.request('enterprise.engineers.recruit', {
        id: item.id,
        version: item.version,
        ...(item.contentHash ? { contentHash: item.contentHash } : {})
      })
      await refresh()
      void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
      return result
    },
    [refresh]
  )

  const update = useCallback(
    async (command: {
      id: number
      version: string
      contentHash: string
      targetVersion: string
      targetContentHash: string
      purpose?: 'update' | 'repair'
    }): Promise<EngineerRecruitResult> => {
      const result = await ipcApi.request('enterprise.engineers.update', command)
      await refresh()
      void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
      return result
    },
    [refresh]
  )

  const toggle = useCallback(async (agentId: string, isEnabled: boolean) => {
    const result = await ipcApi.request('enterprise.engineers.toggle', { agentId, isEnabled })
    setProfiles((current) => current.map((profile) => (profile.agentId === agentId ? result : profile)))
    void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
    return result
  }, [])

  const remove = useCallback(async (agentId: string) => {
    await ipcApi.request('enterprise.engineers.remove', { agentId })
    setProfiles((current) => current.filter((profile) => profile.agentId !== agentId))
    void EventEmitter.emit(EVENT_NAMES.ENGINEERS_CHANGED)
  }, [])

  const preflight = useCallback(
    (agentId: string, selectedMcpIds?: string[]): Promise<EngineerPreflightResult> =>
      ipcApi.request('enterprise.engineers.preflight', { agentId, selectedMcpIds }),
    []
  )

  return {
    items,
    profiles,
    total,
    loading,
    error,
    errorKind,
    refresh,
    refreshMarket,
    detail,
    recruit,
    update,
    toggle,
    remove,
    preflight
  }
}
