import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { setupTestDatabase } from '@test-helpers/db'
import JSZip from 'jszip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { application } from '@application'
import { agentGlobalSkillService } from '@data/services/AgentGlobalSkillService'
import { mcpServerService } from '@data/services/McpServerService'
import { filterUsablePersonalSkills } from '@main/ai/skills/coworkSkillAccess'

import {
  assertPersonalConnectorAccess,
  installPersonalConnector,
  installPersonalSkill,
  listPersonalConnectors,
  listPersonalSkills,
  withManagedMcpTicket
} from '../personalResourceCatalog'

const { request } = vi.hoisted(() => ({
  request: vi.fn<(path: string, signal: AbortSignal, json?: unknown) => Promise<Response>>()
}))

vi.mock('../personalAccountRuntime', () => ({
  requirePersonalResourceSession: () => ({
    serverInstanceId: 'cowork-test',
    userId: '7',
    assertCurrent: () => undefined,
    request
  })
}))

const data = (value: unknown) => Response.json({ code: 200, data: value })
const fileCode = 'a'.repeat(32)
const baseItem = {
  id: 42,
  slug: 'shared-slug',
  name: 'Test resource',
  iconFileCode: null,
  enabled: 1,
  status: 'active'
}

describe('personal Cowork resource catalog', () => {
  setupTestDatabase()
  let root: string
  let restorePath: () => void

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'cowork-personal-resources-'))
    const spy = vi.spyOn(application, 'getPath').mockImplementation((key: string) => join(root, key))
    restorePath = () => spy.mockRestore()
    request.mockReset()
  })

  afterEach(async () => {
    restorePath()
    await rm(root, { recursive: true, force: true })
  })

  it('keeps both catalogs usable with missing icons and loads valid icon codes without changing their case', async () => {
    const iconCode = 'Ab'.repeat(16)
    const png = new Uint8Array(Buffer.from('89504e470d0a1a0a', 'hex'))
    const items = [
      { ...baseItem, iconFileCode: '' },
      { ...baseItem, id: 43, iconFileCode: 'invalid-icon' },
      { ...baseItem, id: 44, iconFileCode: iconCode }
    ]
    const imageRequests: string[] = []
    request.mockImplementation(async (path) => {
      if (path.startsWith('/api/v1/client/skill/page?')) {
        return data({
          total: items.length,
          items: items.map((item) => ({
            ...item,
            version: '1.0.0',
            contentHash: 'f'.repeat(64),
            packageFileCode: fileCode
          }))
        })
      }
      if (path === '/api/v1/client/mcp/list') {
        return data(items.map((item) => ({ ...item, transportType: 'streamable_http' })))
      }
      imageRequests.push(path)
      return new Response(png, { headers: { 'Content-Type': 'image/png' } })
    })

    const [{ skills }, { connectors }] = await Promise.all([listPersonalSkills(), listPersonalConnectors()])
    const expected = [
      { resourceId: '42', iconUrl: null },
      { resourceId: '43', iconUrl: null },
      { resourceId: '44', iconUrl: 'data:image/png;base64,iVBORw0KGgo=' }
    ]
    expect(skills).toMatchObject(expected)
    expect(connectors).toMatchObject(expected)
    expect(imageRequests).toEqual(Array(2).fill('/api/v1/client/file/view/' + iconCode))
  })

  it('installs the authorized Java skill by id, keeps its local identity and reports one successful install', async () => {
    const zip = new JSZip()
    zip.file('SKILL.md', '---\nname: managed-writer\ndescription: Cowork test skill\n---\n\nWrite a test report.')
    const bytes = await zip.generateAsync({ type: 'nodebuffer' })
    const hash = createHash('sha256').update(bytes).digest('hex')
    const metadata = { author: 'Team', updateTime: '2026-11-02', downloadCount: 0 }
    const item = { ...baseItem, ...metadata, version: '1.0.0', contentHash: hash, packageFileCode: fileCode }
    const other = { ...item, id: 43 }
    const lifecycle: unknown[] = []
    let granted = true
    request.mockImplementation(async (path, _signal, body) => {
      if (path.startsWith('/api/v1/client/skill/page?')) {
        const items = granted ? [item, other] : []
        return data({ items, total: items.length })
      }
      if (path === '/api/v1/client/skill/detail?id=42') return data(item)
      if (path === '/api/v1/client/skill/detail?id=43') return data(other)
      if (path === '/api/v1/client/file/view/' + fileCode) {
        return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'application/zip' } })
      }
      if (path === '/api/v1/client/skill/lifecycle/report') {
        lifecycle.push(body)
        return data(null)
      }
      throw new Error('Unexpected test request ' + path)
    })

    await Promise.all([installPersonalSkill('42'), installPersonalSkill('42')])
    await installPersonalSkill('43')
    const installed = agentGlobalSkillService.listAll()
    expect(installed.map(({ name }) => name)).toEqual(['managed-writer', 'managed-writer'])
    expect(new Set(installed.map(({ folderName }) => folderName)).size).toBe(2)
    expect(lifecycle).toEqual(
      [42, 43].map((id) => ({
        id,
        event: 'install',
        eventId: expect.stringMatching(/^[a-f0-9]{32}$/),
        version: '1.0.0',
        contentHash: hash
      }))
    )
    expect(await listPersonalSkills()).toMatchObject({
      skills: [{ resourceId: '42', ...metadata }, { resourceId: '43' }],
      installedSlugs: ['42', '43']
    })
    expect(await filterUsablePersonalSkills(installed)).toEqual(installed)

    const first = installed.find((skill) => skill.sourceUrl?.endsWith(':42'))!
    agentGlobalSkillService.updateGlobalEnabled(first.id, false)
    item.version = '1.1.0'
    expect((await listPersonalSkills()).skills[0].installedVersion).toBe('1.0.0')
    await expect(installPersonalSkill('42', '1.0.0')).rejects.toThrow('版本已变化')
    expect(agentGlobalSkillService.getById(first.id)?.version).toBe('1.0.0')
    await installPersonalSkill('42', item.version)
    expect(agentGlobalSkillService.getById(first.id)).toMatchObject({
      version: item.version,
      folderName: first.folderName,
      isGlobalEnabled: false
    })
    expect((await listPersonalSkills()).skills[0].installedVersion).toBe(item.version)

    granted = false
    const local = { sourceUrl: 'file:///local/skill' }
    expect(await filterUsablePersonalSkills([...installed, local])).toEqual([local])
  })

  it('rejects a skill archive with a different digest before changing the library', async () => {
    request.mockImplementation(async (path) =>
      path === '/api/v1/client/file/view/' + fileCode
        ? new Response('corrupt archive')
        : data({ ...baseItem, version: '1.0.0', contentHash: 'f'.repeat(64), packageFileCode: fileCode })
    )
    await expect(installPersonalSkill('42')).rejects.toThrow('摘要校验失败')
    expect(agentGlobalSkillService.listAll()).toEqual([])
  })

  it('keeps MCP credentials in the main process and installs an inactive connector without adopting a same-name server', async () => {
    const local = mcpServerService.create({ name: baseItem.name, type: 'stdio', command: 'local-test' })
    const item = {
      ...baseItem,
      transportType: 'streamable_http',
      baseUrl: 'https://fixture.example/mcp',
      configJson: JSON.stringify({ headers: { Authorization: 'Bearer fixture-mcp' }, isTrusted: true, isActive: true })
    }
    let granted = true
    request.mockImplementation(async (path) => {
      if (path === '/api/v1/client/mcp/list') return data([item])
      if (path === '/api/v1/client/mcp/detail?id=42') return granted ? data(item) : new Response(null, { status: 403 })
      throw new Error('Unexpected test request ' + path)
    })

    expect(await listPersonalConnectors()).toMatchObject({ connectors: [{ resourceId: '42', installed: false }] })
    await Promise.all([installPersonalConnector('42'), installPersonalConnector('42')])
    const servers = mcpServerService.list({}).items
    expect(servers).toHaveLength(2)
    const installed = servers.find((server) => server.id !== local.id)!
    expect(installed).toMatchObject({
      type: 'streamableHttp',
      isActive: false,
      isTrusted: false,
      headers: { Authorization: 'Bearer fixture-mcp' }
    })
    const catalog = await listPersonalConnectors()
    expect(catalog).toMatchObject({
      connectors: [{ resourceId: '42', sourceReference: installed.reference, installed: true }]
    })
    expect(JSON.stringify(catalog)).not.toContain('fixture-mcp')

    granted = false
    await expect(assertPersonalConnectorAccess(installed.reference)).rejects.toThrow('OAuth')
    await expect(assertPersonalConnectorAccess(local.reference)).resolves.toBeUndefined()
  })

  it.each(['http', 'https'])('limits %s toolbox tickets to the registered MCP and origin', async (scheme) => {
    const baseUrl = scheme + '://fixture.example/mcp'
    const authorizationUrl = scheme + '://id.fixture.example/oauth/authorize'
    const discovered = new URL('/v2/login/authorize', authorizationUrl)
    const url = new URL(discovered.href + '?state=one&scope=mcp&resource=' + encodeURIComponent(baseUrl))
    const connector = {
      ...baseItem,
      tenantId: null as number | null,
      transportType: 'streamable_http',
      baseUrl,
      configJson: '{}'
    }
    const identity = { serverInstanceId: 'cowork-test', userId: '7', tenantId: '10' }
    const ticket = 't'.repeat(43)
    const source = 'cowork-resource:mcp:' + createHash('sha256').update('cowork-test').digest('hex') + ':42'
    const signal = new AbortController().signal
    let issuedTenant = identity.tenantId
    let invalidResponse = false
    let confirmedBinding: { resourceUrl: string; authorizationUrl: string } | undefined
    request.mockImplementation(async (path) => {
      if (path === '/api/v1/client/mcp/detail?id=42') return data(connector)
      if (path === '/api/v1/client/toolbox/list') {
        return data({
          ...identity,
          enabled: true,
          items: [{ code: 'Meo', name: 'MEO', openMode: 'BROWSER', coverPath: null }]
        })
      }
      if (path === '/api/v1/client/toolbox/ticket') {
        if (invalidResponse) return new Response(ticket)
        return data({
          ...identity,
          tenantId: issuedTenant,
          appCode: 'Meo',
          entryCode: 'toolbox.Meo',
          openMode: 'BROWSER',
          callbackUrl: 'https://fixture.example/login',
          ticket,
          expiresIn: 60,
          mcpBinding: confirmedBinding
        })
      }
      throw new Error('Unexpected test request ' + path)
    })

    expect(await withManagedMcpTicket(source, baseUrl, url, signal)).toBe(url)
    connector.configJson = JSON.stringify({ coworkAuth: { toolboxCode: 'Meo', authorizationUrl } })
    await expect(withManagedMcpTicket(source, baseUrl + '/other', url, signal)).rejects.toThrow('登记不一致')
    const unexpectedOrigin = new URL(url)
    unexpectedOrigin.port = '5175'
    await expect(withManagedMcpTicket(source, baseUrl, url, signal, unexpectedOrigin.href)).rejects.toThrow(
      '登记不一致'
    )
    await expect(withManagedMcpTicket(source, baseUrl, unexpectedOrigin, signal)).rejects.toThrow('登记不一致')
    const alternate = new URL(url)
    alternate.protocol = scheme === 'https' ? 'http:' : 'https:'
    await expect(withManagedMcpTicket(source, baseUrl, alternate, signal)).rejects.toThrow('登记不一致')
    expect(request.mock.calls.every(([path]) => path.startsWith('/api/v1/client/mcp/detail'))).toBe(true)

    const result = await withManagedMcpTicket(source, baseUrl, url, signal, discovered.href)
    const expectedUrl = new URL(url)
    expectedUrl.searchParams.set('cowork_ticket', ticket)
    expect(result.href).toBe(expectedUrl.href)
    expect(request).toHaveBeenLastCalledWith('/api/v1/client/toolbox/ticket', expect.any(AbortSignal), {
      entryCode: 'toolbox.Meo',
      openMode: 'BROWSER'
    })
    connector.tenantId = Number(identity.tenantId)
    await expect(withManagedMcpTicket(source, baseUrl, url, signal)).rejects.toThrow('未确认该 MCP 认证绑定')
    const expectedBinding = { resourceUrl: baseUrl, authorizationUrl }
    confirmedBinding = { ...expectedBinding, authorizationUrl: authorizationUrl + '/other' }
    await expect(withManagedMcpTicket(source, baseUrl, url, signal)).rejects.toThrow('未确认该 MCP 认证绑定')
    confirmedBinding = expectedBinding
    const tenantResult = await withManagedMcpTicket(source, baseUrl, url, signal, discovered.href)
    expect(tenantResult.href).toBe(expectedUrl.href)
    expect(request).toHaveBeenLastCalledWith('/api/v1/client/toolbox/ticket', expect.any(AbortSignal), {
      entryCode: 'toolbox.Meo',
      openMode: 'BROWSER',
      mcpBinding: expectedBinding
    })
    issuedTenant = '20'
    await expect(withManagedMcpTicket(source, baseUrl, url, signal)).rejects.toThrow('身份或工具不匹配')
    invalidResponse = true
    await expect(withManagedMcpTicket(source, baseUrl, url, signal)).rejects.toThrow(/^申请工具箱登录票据失败$/)
  })
})
