import { afterEach, describe, expect, it, vi } from 'vitest'

import { PersonalResourceClient } from '@main/enterprise/PersonalResourceClient'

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
})
