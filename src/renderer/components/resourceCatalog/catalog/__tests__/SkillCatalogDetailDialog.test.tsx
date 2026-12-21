// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { MockUseDataApiUtils } from '@test-mocks/renderer/useDataApi'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SWRConfig } from 'swr'
import { afterEach, expect, it, vi } from 'vitest'

import { cacheService } from '@data/CacheService'
import { CodeStyleProvider } from '@renderer/components/CodeStyleProvider'
import { OPEN_MAIN_ROUTE_EVENT, type OpenMainRouteEvent } from '@renderer/services/mainWindowNavigation'

import { OrgSkillCatalogViewContent } from '../OrgSkillCatalogView'
import { SkillHubCatalogView } from '../SkillHubCatalogView'

vi.unmock('@cherrystudio/ui')

const originalScrollTo = Element.prototype.scrollTo

afterEach(() => {
  vi.restoreAllMocks()
  Element.prototype.scrollTo = originalScrollTo
  cleanup()
  vi.mocked(window.api.ipcApi.request).mockReset()
  MockUseDataApiUtils.resetMocks()
})

it('opens a featured skill without installing it and shows its version even when tagged', async () => {
  const user = userEvent.setup()
  const skill = {
    slug: 'report',
    name: 'Daily Report',
    description: 'Summarize tasks',
    version: '1.0.0',
    contentHash: 'hash',
    downloadUrl: '/report',
    author: 'River',
    updateTime: '2026-12-01 12:00:00',
    downloadCount: 156,
    categories: [{ code: 'office', name: 'Office' }],
    tags: [
      { code: 'writing', name: 'Writing' },
      { code: 'design', name: 'Design' }
    ]
  }
  MockUseDataApiUtils.mockQueryData('/skills', [
    {
      id: 'local-report',
      name: skill.name,
      folderName: skill.slug,
      sourceUrl: 'org-skill:report',
      source: 'local',
      displayName: null,
      displayNameEn: null,
      description: skill.description,
      descriptionEn: null,
      namespace: null,
      author: null,
      version: skill.version,
      sourceTags: [],
      contentHash: skill.contentHash,
      isGlobalEnabled: true,
      isEnabled: true,
      mirrorEnabled: false,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01'
    }
  ])
  const install = vi.fn()
  render(
    <OrgSkillCatalogViewContent
      catalog={{
        skills: [{ ...skill, slug: 'notes', name: 'Notes', author: '   ' }, skill],
        loading: false,
        error: null,
        install,
        installing: new Set(),
        refetch: vi.fn(),
        disabledSlugs: [],
        installedSlugs: new Set(['report']),
        remove: vi.fn()
      }}
    />
  )
  let target = ''
  const onRoute = (event: Event) => {
    event.preventDefault()
    target = (event as OpenMainRouteEvent).detail.path
  }
  window.addEventListener(OPEN_MAIN_ROUTE_EVENT, onRoute)
  try {
    await user.click(screen.getByRole('button', { name: '去使用' }))
    expect(target).toBe('/app/new-task?mode=agent&skillId=local-report')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  } finally {
    window.removeEventListener(OPEN_MAIN_ROUTE_EVENT, onRoute)
  }
  const cardColor = getComputedStyle(screen.getByText('D')).backgroundColor
  expect(cardColor).not.toBe(getComputedStyle(screen.getByText('N')).backgroundColor)
  await user.click(screen.getByRole('button', { name: skill.name }))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.queryByText('上架时间')).not.toBeInTheDocument()
  expect(getComputedStyle(dialog.getByText('D')).backgroundColor).toBe(cardColor)
  for (const text of [
    skill.name,
    skill.description,
    'v1.0.0',
    'Office',
    'Writing · Design',
    'River',
    '2026-12-01',
    '下载量',
    '156'
  ]) {
    expect(dialog.getByText(text)).toBeVisible()
  }
  expect(dialog.getByRole('button', { name: '已安装' })).toBeDisabled()
  expect(install).not.toHaveBeenCalled()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Notes' }))
  expect(within(screen.getByRole('dialog')).getByText('雪浪云')).toBeVisible()
})

it('offers a manual update in Picks only for a newer installed resource', async () => {
  const user = userEvent.setup()
  MockUseDataApiUtils.mockQueryData('/skills', [])
  const install = vi.fn().mockResolvedValue(true)
  const skill = {
    slug: 'report',
    resourceId: '42',
    name: 'Report',
    description: 'Draft',
    version: 'v1.10',
    installedVersion: '1.9.0',
    contentHash: 'hash',
    downloadUrl: ''
  }
  render(
    <OrgSkillCatalogViewContent
      catalog={{
        skills: [skill, { ...skill, resourceId: '43', name: 'Old', installedVersion: '2.0.0' }],
        loading: false,
        error: null,
        install,
        installing: new Set(),
        refetch: vi.fn(),
        disabledSlugs: [],
        installedSlugs: new Set(['42', '43']),
        remove: vi.fn()
      }}
    />
  )
  const update = screen.getByRole('button', { name: '更新' })
  expect(update).toBeEnabled()
  expect(update).toHaveTextContent(/^$/)
  await user.hover(update)
  expect(await screen.findByRole('tooltip')).toHaveTextContent('更新')
  await user.unhover(update)
  await user.click(screen.getByRole('button', { name: 'Report' }))
  expect(install).not.toHaveBeenCalled()
  for (const text of ['当前版本', 'v1.9.0', '最新版本', 'v1.10']) expect(screen.getByText(text)).toBeVisible()
  const action = within(screen.getByRole('dialog')).getByRole('button', { name: '更新' })
  expect(action).toHaveTextContent('更新')
  await user.click(action)
  expect(install).toHaveBeenCalledWith('42')
})

it.each([false, true])('shows SkillHub metadata without the overview after retry (updating=%s)', async (updating) => {
  const user = userEvent.setup()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Element.prototype.scrollTo = vi.fn()
  const item = {
    id: 'report',
    name: 'Report',
    description: 'Draft',
    version: 'v1.2',
    updatedAt: '2026-12-02',
    downloadCount: 42,
    industry: 'Design',
    domain: 'UI',
    dependencies: ['charts']
  }
  const guide =
    '## Getting started\n\nUse **charts**.\nNext line.\n\n- First\n- Second\n\n```text\nline one\nline two\n```'
  let failed = false
  if (updating) cacheService.setPersist('skills.skillhub.descriptions', { 'skillhub:report@v1.1': 'Old report' })
  MockUseDataApiUtils.mockQueryData(
    '/skills',
    updating
      ? [
          {
            id: 'local-report',
            name: 'Report',
            source: 'marketplace',
            sourceUrl: 'skillhub:report@v1.1',
            folderName: 'report',
            version: null,
            isGlobalEnabled: false,
            isEnabled: false,
            mirrorEnabled: false,
            displayName: null,
            displayNameEn: null,
            description: null,
            descriptionEn: null,
            namespace: null,
            author: null,
            sourceTags: [],
            contentHash: 'hash',
            createdAt: '2026-01-01',
            updatedAt: '2026-01-01'
          }
        ]
      : []
  )
  vi.mocked(window.api.ipcApi.request).mockImplementation(async (route) => {
    if (route === 'skill.skillhub.install') return { ok: true, data: { exportConflicts: [] } }
    if (route === 'skill.skillhub.filters') return { ok: true, data: { industries: [], domains: [] } }
    if (route === 'skill.skillhub.list') return { ok: true, data: { records: [item], pages: 1 } }
    if (route === 'skill.skillhub.detail') {
      if (!failed) {
        failed = true
        throw new Error('offline')
      }
      return { ok: true, data: { ...item, downloadCount: 0, author: 'Mei', description: 'Full description', guide } }
    }
    throw new Error(route)
  })
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <SkillHubCatalogView search="" />
    </SWRConfig>,
    { wrapper: CodeStyleProvider }
  )
  const card = await screen.findByRole('button', { name: item.name })
  const cardColor = getComputedStyle(screen.getByText('R')).backgroundColor
  if (updating) expect(screen.getByRole('button', { name: '更新' })).toBeEnabled()
  await user.click(card)
  const dialog = within(screen.getByRole('dialog'))
  await user.click(await dialog.findByRole('button', { name: '重试' }))
  expect(await dialog.findByText('Mei')).toBeVisible()
  if (updating) expect(dialog.getByText('v1.1')).toBeVisible()
  expect(getComputedStyle(dialog.getByText('R')).backgroundColor).toBe(cardColor)
  for (const text of ['Full description', 'v1.2', 'Design', 'UI', '2026-12-02', '下载量', '0']) {
    expect(dialog.getAllByText(text)[0]).toBeVisible()
  }
  expect(dialog.queryByText('上架时间')).not.toBeInTheDocument()
  expect(dialog.queryByText('概览')).not.toBeInTheDocument()
  expect(dialog.queryByText(/Getting started/)).not.toBeInTheDocument()
  expect(dialog.queryByText('charts')).not.toBeInTheDocument()
  await user.click(dialog.getByRole('button', { name: updating ? '更新' : '安装' }))
  await waitFor(() =>
    expect(window.api.ipcApi.request).toHaveBeenCalledWith('skill.skillhub.install', {
      id: item.id,
      version: item.version
    })
  )
  await waitFor(() =>
    expect(cacheService.getPersist('skills.skillhub.descriptions')['skillhub:report@v1.2']).toBe('Full description')
  )
})
