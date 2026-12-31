import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  parsePersonalModelSnapshot,
  PersonalModelPreparationTimeoutError,
  waitForPersonalModelConfig
} from '../personalModelConfig'

const identity = { serverInstanceId: 'server', userId: '7' }
const empty = { ...identity, tenantId: '9', providers: [] }
const ready = {
  ...empty,
  status: 'READY',
  providers: [
    {
      id: '42',
      name: 'Cowork',
      apiKey: 'controlled-key',
      defaultChatEndpoint: 'openai-responses',
      endpointConfigs: { 'openai-responses': { baseUrl: 'https://models.example/v1' } },
      models: [{ id: 'authorized-model', endpointTypes: ['openai-responses'] }]
    }
  ]
}

// 回归登录早于Key完成、超时及取消；准备响应不得作为最终空配置返回给持久化逻辑。
describe('personal model preparation', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('returns only the ready snapshot after read-only polling', async () => {
    let reads = 0
    let preparing = false
    const pending = waitForPersonalModelConfig(
      async () => {
        reads++
        return reads < 3 ? { ...empty, status: 'PREPARING' } : ready
      },
      identity,
      new AbortController().signal,
      () => {
        preparing = true
      }
    )
    const result = expect(pending).resolves.toEqual(ready)
    await vi.advanceTimersByTimeAsync(1999)
    expect(preparing).toBe(true)
    expect(reads).toBe(1)
    await vi.advanceTimersByTimeAsync(2001)
    await result
    expect(reads).toBe(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('bounds waiting to sixty seconds and permits a fresh explicit retry', async () => {
    let reads = 0
    const pending = waitForPersonalModelConfig(
      async () => {
        reads++
        return { ...empty, status: 'PREPARING' }
      },
      identity,
      new AbortController().signal,
      () => undefined
    )
    const result = expect(pending).rejects.toBeInstanceOf(PersonalModelPreparationTimeoutError)
    await vi.advanceTimersByTimeAsync(60_000)
    await result
    const completedReads = reads
    await vi.advanceTimersByTimeAsync(30_000)
    expect(reads).toBe(completedReads)
    expect(vi.getTimerCount()).toBe(0)
    await expect(
      waitForPersonalModelConfig(
        async () => ready,
        identity,
        new AbortController().signal,
        () => undefined
      )
    ).resolves.toEqual(ready)
  })

  it('includes an in-flight network wait in the total budget', async () => {
    let reads = 0
    let requestSignal: AbortSignal | undefined
    const pending = waitForPersonalModelConfig(
      async (signal) => {
        reads++
        if (reads === 1) return { ...empty, status: 'PREPARING' }
        requestSignal = signal
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        })
      },
      identity,
      new AbortController().signal,
      () => undefined
    )
    const result = expect(pending).rejects.toBeInstanceOf(PersonalModelPreparationTimeoutError)
    await vi.advanceTimersByTimeAsync(60_000)
    await result
    expect(requestSignal?.aborted).toBe(true)
    expect(reads).toBe(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels polling when the account stops and rejects late responses', async () => {
    const controller = new AbortController()
    let reads = 0
    const pending = waitForPersonalModelConfig(
      async () => {
        reads++
        return { ...empty, status: 'PREPARING' }
      },
      identity,
      controller.signal,
      () => undefined
    )
    const result = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(1000)
    controller.abort()
    await result
    await vi.advanceTimersByTimeAsync(60_000)
    expect(reads).toBe(1)
    expect(vi.getTimerCount()).toBe(0)

    let complete: (value: unknown) => void = () => undefined
    const nextController = new AbortController()
    const late = waitForPersonalModelConfig(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
      identity,
      nextController.signal,
      () => undefined
    )
    const lateResult = expect(late).rejects.toMatchObject({ name: 'AbortError' })
    nextController.abort()
    complete(ready)
    await lateResult
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([empty, { ...empty, status: 'UNCONFIGURED' }, ready])(
    'accepts final and legacy snapshots without polling',
    async (snapshot) => {
      let reads = 0
      await expect(
        waitForPersonalModelConfig(
          async () => {
            reads++
            return snapshot
          },
          identity,
          new AbortController().signal,
          () => {
            throw new Error('Unexpected preparation')
          }
        )
      ).resolves.toEqual(snapshot)
      expect(reads).toBe(1)
      expect(vi.getTimerCount()).toBe(0)
    }
  )

  it.each([
    { ...empty, status: 'UNKNOWN' },
    { ...empty, status: null },
    { ...empty, status: 'READY' },
    { ...ready, status: 'UNCONFIGURED' },
    { ...empty, status: 'PREPARING', userId: '8' },
    { ...empty, status: 'PREPARING', serverInstanceId: 'other' }
  ])('rejects invalid status or identity before waiting or applying configuration', async (snapshot) => {
    expect(() => parsePersonalModelSnapshot(snapshot, identity)).toThrow()
    await expect(
      waitForPersonalModelConfig(
        async () => snapshot,
        identity,
        new AbortController().signal,
        () => {
          throw new Error('Unexpected preparation')
        }
      )
    ).rejects.toThrow()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('surfaces a failed read after preparation instead of returning an empty snapshot', async () => {
    let reads = 0
    const pending = waitForPersonalModelConfig(
      async () => {
        if (++reads === 1) return { ...empty, status: 'PREPARING' }
        throw new Error('Configuration unavailable')
      },
      identity,
      new AbortController().signal,
      () => undefined
    )
    const result = expect(pending).rejects.toThrow('Configuration unavailable')
    await vi.advanceTimersByTimeAsync(2000)
    await result
    expect(vi.getTimerCount()).toBe(0)
  })
})
