import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EnterpriseStatus } from '@shared/ipc/schemas/enterprise'

const mocks = vi.hoisted(() => ({ request: vi.fn(), listener: null as ((status: EnterpriseStatus) => void) | null }))
vi.mock('@renderer/ipc', () => ({
  ipcApi: { request: mocks.request },
  useIpcOn: (_event: string, listener: NonNullable<typeof mocks.listener>) => {
    mocks.listener = listener
  }
}))

import { useOrgAccountSession } from '../useOrgAccountSession'

const signedOut: EnterpriseStatus = {
  phase: 'signed-out',
  authMode: 'management-java',
  generation: 1,
  groupId: null,
  displayName: null,
  phone: null,
  role: null
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  mocks.request
    .mockReset()
    .mockImplementation(async (route: string) =>
      route === 'enterprise.status.get' ? signedOut : { unavailable: false }
    )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('enterprise Java session', () => {
  const signedIn: EnterpriseStatus = { ...signedOut, phase: 'signed-in', generation: 2, displayName: 'Test user' }

  it('keeps a new session when the initial status query finishes late', async () => {
    const initial = deferred<EnterpriseStatus>()
    mocks.request.mockReturnValueOnce(initial.promise)
    const { result } = renderHook(() => useOrgAccountSession())
    act(() => mocks.listener?.(signedIn))
    await act(async () => initial.resolve(signedOut))
    expect(result.current.status).toEqual(signedIn)
  })

  it('ignores an older generation after login', async () => {
    const { result } = renderHook(() => useOrgAccountSession())
    await waitFor(() => expect(result.current.loadState).toBe('ready'))
    act(() => mocks.listener?.(signedIn))
    act(() => mocks.listener?.(signedOut))
    expect(result.current.status).toEqual(signedIn)
  })

  it('keeps the current account when native logout confirmation is cancelled', async () => {
    mocks.request.mockResolvedValueOnce(signedIn)
    const { result } = renderHook(() => useOrgAccountSession())
    await waitFor(() => expect(result.current.status).toEqual(signedIn))
    mocks.request.mockClear().mockResolvedValueOnce({ state: 'cancelled', revocationWarning: null })

    await act(() => result.current.logout({ withConfirmation: true }))

    expect(result.current.status).toEqual(signedIn)
    expect(result.current.isLoggingOut).toBe(false)
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('enterprise.session.logout_with_confirmation', {
      logoutLabel: expect.any(String),
      cancelLabel: expect.any(String)
    })
  })

  it('discards a late resource availability result after switching identity', async () => {
    const previous = deferred<{ unavailable: boolean }>()
    mocks.request.mockResolvedValueOnce(signedOut).mockReturnValueOnce(previous.promise)
    const { result } = renderHook(() => useOrgAccountSession())
    await waitFor(() => expect(result.current.loadState).toBe('ready'))
    act(() => mocks.listener?.(signedIn))
    await act(async () => previous.resolve({ unavailable: true }))
    expect(result.current.orgUnavailable).toBe(false)
  })
})
