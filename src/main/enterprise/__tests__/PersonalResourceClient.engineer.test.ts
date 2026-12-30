import { afterEach, describe, expect, it, vi } from 'vitest'

import { PersonalResourceClient, PersonalResourceError } from '@main/enterprise/PersonalResourceClient'

const hash = 'a'.repeat(64)
const card = {
  id: 7,
  version: '1.2.0',
  contentHash: hash,
  name: '工程师',
  description: '负责测试',
  recruitCount: 12,
  categories: [],
  tags: []
}
const detail = {
  ...card,
  guideQuestions: ['先做什么？'],
  skills: [],
  connectors: []
}

describe('PersonalResourceClient engineer APIs', () => {
  const request = vi.fn<(path: string, signal: AbortSignal, body?: unknown) => Promise<Response>>()
  const session = {
    request,
    assertCurrent: vi.fn()
  } as never

  afterEach(() => request.mockReset())

  it('串联工程师目录、详情、招募、版本检查和更新接口', async () => {
    const calls: Array<{ path: string; body?: unknown }> = []
    request.mockImplementation(async (path, _signal, body) => {
      calls.push({ path, body })
      if (path.startsWith('/api/v1/client/engineer/page')) {
        return Response.json({ code: 200, data: { items: [card], total: 1 } })
      }
      if (path.includes('/engineer/detail')) return Response.json({ code: 200, data: detail })
      if (path.endsWith('/engineer/recruit') || path.endsWith('/engineer/version/update')) {
        return Response.json({
          code: 200,
          data: { snapshot: { ...detail, instructions: '执行任务' }, contentHash: hash }
        })
      }
      return Response.json({
        code: 200,
        data: {
          items: [
            {
              id: 7,
              version: '1.0.0',
              contentHash: hash,
              marketStatus: 'published',
              latestVersion: '1.2.0',
              updateAvailable: true,
              canRun: true,
              blockedBy: []
            }
          ]
        }
      })
    })

    const client = new PersonalResourceClient(session)
    expect(await client.listEngineers({ keyword: '测试', sort: 'latest', page: 2, pageSize: 10 })).toEqual({
      items: [card],
      total: 1
    })
    expect(await client.getEngineer(7)).toEqual(detail)
    expect((await client.recruitEngineer({ id: 7, version: '1.2.0', contentHash: hash })).snapshot.instructions).toBe(
      '执行任务'
    )
    expect(
      (await client.checkEngineerVersions([{ id: 7, version: '1.0.0', contentHash: hash }])).items[0].updateAvailable
    ).toBe(true)
    await client.updateEngineer({
      id: 7,
      version: '1.0.0',
      contentHash: hash,
      targetVersion: '1.2.0',
      targetContentHash: hash
    })

    expect(calls.map(({ path }) => path)).toEqual([
      '/api/v1/client/engineer/page?keyword=%E6%B5%8B%E8%AF%95&sort=latest&page=2&pageSize=10',
      '/api/v1/client/engineer/detail?id=7',
      '/api/v1/client/engineer/recruit',
      '/api/v1/client/engineer/version/check',
      '/api/v1/client/engineer/version/update'
    ])
    expect(calls[2].body).toEqual({ id: 7, version: '1.2.0', contentHash: hash })
    expect(calls[3].body).toEqual({ versions: [{ id: 7, version: '1.0.0', contentHash: hash }] })
  })

  it.each([
    [401, 'auth', false],
    [403, 'auth', false],
    [429, 'rate_limit', true],
    [503, 'server', true]
  ] as const)('将 HTTP %s 映射为可判断的资源错误', async (status, kind, retryable) => {
    request.mockResolvedValue(new Response(JSON.stringify({ message: '服务端提示' }), { status }))

    const client = new PersonalResourceClient(session)
    const error = await client.getEngineer(7).catch((cause) => cause)

    expect(error).toBeInstanceOf(PersonalResourceError)
    expect(error).toMatchObject({ kind, status, retryable })
    expect((error as Error).message).toBe(kind === 'auth' ? '当前 OAuth 授权已失效，请重新登录雪浪工匠后重试' : '服务端提示')
  })

  it('拒绝越界分页参数，避免把无效请求发给服务端', async () => {
    const client = new PersonalResourceClient(session)

    await expect(client.listEngineers({ page: 0 })).rejects.toThrow('page 参数无效')
    await expect(client.listEngineers({ pageSize: 101 })).rejects.toThrow('pageSize 参数无效')
    expect(request).not.toHaveBeenCalled()
  })

  it('将网络异常标记为可重试，同时保留取消语义', async () => {
    request.mockRejectedValue(new TypeError('fetch failed'))
    const client = new PersonalResourceClient(session)

    await expect(client.getEngineer(7)).rejects.toMatchObject({ kind: 'network', retryable: true })
    await expect(client.getEngineer(7)).rejects.toThrow('无法连接雪浪工匠')
  })
})
