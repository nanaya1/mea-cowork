// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  invalidate: vi.fn()
}))

vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('@renderer/hooks/useSkills', () => ({ useInvalidateSkills: () => mocks.invalidate }))
vi.mock('@logger', () => ({
  loggerService: { withContext: () => ({ warn: vi.fn(), error: vi.fn() }) }
}))

import { useOrgSkills } from '../useOrgSkills'

// 可控的 deferred promise：用于精确控制 resolve/reject 时机
function deferred<T = unknown>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useOrgSkills', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.request.mockImplementation(async (route: string) => {
      if (route === 'enterprise.skills.list') return { skills: [], installedSlugs: [] }
      if (route === 'enterprise.skills.listDisabled') return { disabled: [] }
      throw new Error(`unexpected route: ${route}`)
    })
  })

  it('does not request while signed out and refetches after sign-in', async () => {
    const { rerender } = renderHook(({ enabled }) => useOrgSkills(enabled), { initialProps: { enabled: false } })

    expect(mocks.request).not.toHaveBeenCalled()

    rerender({ enabled: true })

    await waitFor(() => {
      // 自动刷新（登录/切回页签触发）走主进程 TTL 缓存，不带 force；force 仅保留给手动刷新
      expect(mocks.request).toHaveBeenCalledWith('enterprise.skills.list', { force: false })
    })
  })

  it('discards an in-flight response after signing out', async () => {
    let resolveList:
      | ((value: {
          skills: Array<{
            slug: string
            name: string
            description: string
            version: string
            contentHash: string
            downloadUrl: string
          }>
          installedSlugs: string[]
        }) => void)
      | undefined
    mocks.request.mockImplementation(
      (route: string) =>
        new Promise((resolve, reject) => {
          if (route === 'enterprise.skills.list') resolveList = resolve
          else reject(new Error(`unexpected route: ${route}`))
        })
    )
    const { result, rerender } = renderHook(({ enabled }) => useOrgSkills(enabled), { initialProps: { enabled: true } })

    await waitFor(() => expect(resolveList).toBeTypeOf('function'))
    rerender({ enabled: false })
    resolveList?.({
      skills: [
        {
          slug: 'late-skill',
          name: '迟到技能',
          description: '',
          version: '1.0.0',
          contentHash: 'hash',
          downloadUrl: '/download'
        }
      ],
      installedSlugs: []
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.skills).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('keeps a previous request error while signed out and recovers after sign-in', async () => {
    mocks.request.mockRejectedValueOnce(new Error('Invalid input for enterprise.skills.list'))
    const { result, rerender } = renderHook(({ enabled }) => useOrgSkills(enabled), { initialProps: { enabled: true } })

    await waitFor(() => expect(result.current.error).toBe('Invalid input for enterprise.skills.list'))

    // 未启用时保留错误（视图不可见；重新启用后的刷新开始时会清除）
    rerender({ enabled: false })
    expect(result.current.error).toBe('Invalid input for enterprise.skills.list')

    mocks.request.mockImplementation(async (route: string) => {
      if (route === 'enterprise.skills.list') return { skills: [], installedSlugs: [] }
      if (route === 'enterprise.skills.listDisabled') return { disabled: [] }
      throw new Error(`unexpected route: ${route}`)
    })
    await act(async () => rerender({ enabled: true }))

    await waitFor(() => expect(result.current.error).toBeNull())
    expect(mocks.request).toHaveBeenCalledWith('enterprise.skills.list', { force: false })
  })

  it('starts with available false before any directory response', async () => {
    const { result } = renderHook(() => useOrgSkills(true))
    expect(result.current.available).toBe(false)
    // 让在途请求解析完成，避免 act 警告
    await waitFor(() => expect(result.current.loading).toBe(false))
  })

  it('sets available true on a successful list response, including an empty directory', async () => {
    const { result } = renderHook(() => useOrgSkills(true))
    await waitFor(() => expect(result.current.available).toBe(true))
    expect(result.current.skills).toEqual([])
  })

  it('keeps the loaded directory when disabled and refreshes in the background after re-enabling', async () => {
    const skill = {
      slug: 's1',
      name: 'S1',
      description: '',
      version: '1.0.0',
      contentHash: 'hash',
      downloadUrl: '/download'
    }
    const refreshed = deferred<{
      skills: Array<{
        slug: string
        name: string
        description: string
        version: string
        contentHash: string
        downloadUrl: string
      }>
      installedSlugs: string[]
    }>()
    let call = 0
    mocks.request.mockImplementation((route: string) => {
      if (route === 'enterprise.skills.list') {
        call += 1
        if (call === 1) return Promise.resolve({ skills: [skill], installedSlugs: [] })
        return refreshed.promise
      }
      if (route === 'enterprise.skills.listDisabled') return Promise.resolve({ disabled: [] })
      throw new Error(`unexpected route: ${route}`)
    })
    const { result, rerender } = renderHook(({ enabled }) => useOrgSkills(enabled), { initialProps: { enabled: true } })

    await waitFor(() => expect(result.current.available).toBe(true))
    expect(result.current.skills).toEqual([skill])

    // 切走页签：目录与可用性保留，加载态结束
    rerender({ enabled: false })
    expect(result.current.loading).toBe(false)
    expect(result.current.available).toBe(true)
    expect(result.current.skills).toEqual([skill])

    // 切回页签：后台刷新（请求在途时 loading 保持 false，不闪整屏 loading）
    rerender({ enabled: true })
    expect(result.current.loading).toBe(false)
    expect(mocks.request).toHaveBeenCalledWith('enterprise.skills.list', { force: false })

    const refreshedSkill = { ...skill, slug: 's2', name: 'S2' }
    await act(async () => {
      refreshed.resolve({ skills: [refreshedSkill], installedSlugs: [] })
    })
    await waitFor(() => expect(result.current.skills).toEqual([refreshedSkill]))
    expect(result.current.available).toBe(true)
    expect(result.current.loading).toBe(false)
  })

  it('requests with force when refetch(true) is called so manual refresh bypasses the main-process TTL cache', async () => {
    const { result } = renderHook(() => useOrgSkills(true))
    await waitFor(() => expect(result.current.available).toBe(true))

    mocks.request.mockClear()
    await act(async () => {
      await result.current.refetch(true)
    })

    expect(mocks.request).toHaveBeenCalledWith('enterprise.skills.list', { force: true })
  })

  it('clears the loaded directory when the account identity changes (resetKey)', async () => {
    const skill = {
      slug: 's1',
      name: 'S1',
      description: '',
      version: '1.0.0',
      contentHash: 'hash',
      downloadUrl: '/download'
    }
    mocks.request.mockImplementation(async (route: string) => {
      if (route === 'enterprise.skills.list') return { skills: [skill], installedSlugs: [] }
      if (route === 'enterprise.skills.listDisabled') return { disabled: [] }
      throw new Error(`unexpected route: ${route}`)
    })
    const { result, rerender } = renderHook(({ enabled, resetKey }) => useOrgSkills(enabled, { resetKey }), {
      initialProps: { enabled: true, resetKey: 'user-a' }
    })

    await waitFor(() => expect(result.current.available).toBe(true))
    expect(result.current.skills).toEqual([skill])

    // 登出（resetKey 变化）：清空目录，避免向新账号展示旧账号的企业数据
    rerender({ enabled: false, resetKey: '' })
    expect(result.current.available).toBe(false)
    expect(result.current.skills).toEqual([])
  })

  it('keeps the list and available=true when a refresh fails after a successful load', async () => {
    const skill = {
      slug: 's1',
      name: 'S1',
      description: '',
      version: '1.0.0',
      contentHash: 'hash',
      downloadUrl: '/download'
    }
    mocks.request.mockImplementation(async (route: string) => {
      if (route === 'enterprise.skills.list') return { skills: [skill], installedSlugs: [] }
      if (route === 'enterprise.skills.listDisabled') return { disabled: [] }
      throw new Error(`unexpected route: ${route}`)
    })
    const { result } = renderHook(() => useOrgSkills(true))

    await waitFor(() => expect(result.current.available).toBe(true))
    expect(result.current.skills).toEqual([skill])

    mocks.request.mockRejectedValueOnce(new Error('network down'))
    await act(async () => {
      await result.current.refetch()
    })

    expect(result.current.skills).toEqual([skill])
    expect(result.current.available).toBe(true)
    expect(result.current.error).toBe('network down')
  })

  it('leaves available false when the initial directory request fails', async () => {
    mocks.request.mockRejectedValue(new Error('boom'))
    const { result } = renderHook(() => useOrgSkills(true))

    await waitFor(() => expect(result.current.error).toBe('boom'))
    expect(result.current.available).toBe(false)
    expect(result.current.skills).toEqual([])
  })
})
