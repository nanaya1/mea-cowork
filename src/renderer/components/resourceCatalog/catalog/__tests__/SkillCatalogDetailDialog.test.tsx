// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'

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
    categories: [{ code: 'office', name: 'Office' }],
    tags: [{ code: 'writing', name: 'Writing' }]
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
        skills: [{ ...skill, slug: 'notes', name: 'Notes' }, skill],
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
  expect(getComputedStyle(dialog.getByText('D')).backgroundColor).toBe(cardColor)
  for (const text of [skill.name, skill.description, 'v1.0.0', 'Office', 'Writing']) {
    expect(dialog.getByText(text)).toBeVisible()
  }
  expect(dialog.getByRole('button', { name: '已安装' })).toBeDisabled()
  expect(install).not.toHaveBeenCalled()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('retains SkillHub metadata and the complete original guide after retrying a failed request', async () => {
  const user = userEvent.setup()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Element.prototype.scrollTo = vi.fn()
  const item = {
    id: 'report',
    name: 'Report',
    description: 'Draft',
    version: 'v1.2',
    industry: 'Design',
    domain: 'UI',
    dependencies: ['charts']
  }
  const guide =
    '## Getting started\n\nUse **charts**.\nNext line.\n\n- First\n- Second\n\n```text\nline one\nline two\n```'
  let failed = false
  MockUseDataApiUtils.mockQueryData('/skills', [])
  vi.mocked(window.api.ipcApi.request).mockImplementation(async (route) => {
    if (route === 'skill.skillhub.install') return { ok: true, data: { exportConflicts: [] } }
    if (route === 'skill.skillhub.filters') return { ok: true, data: { industries: [], domains: [] } }
    if (route === 'skill.skillhub.list') return { ok: true, data: { records: [item], pages: 1 } }
    if (route === 'skill.skillhub.detail') {
      if (!failed) {
        failed = true
        throw new Error('offline')
      }
      return { ok: true, data: { ...item, author: 'Mei', description: 'Full description', guide } }
    }
    throw new Error(route)
  })
  render(<style>{readFileSync('src/renderer/assets/styles/markdown.css', 'utf8')}</style>)
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <SkillHubCatalogView search="" />
    </SWRConfig>,
    { wrapper: CodeStyleProvider }
  )
  const card = await screen.findByRole('button', { name: item.name })
  const cardColor = getComputedStyle(screen.getByText('R')).backgroundColor
  await user.click(card)
  const dialog = within(screen.getByRole('dialog'))
  await user.click(await dialog.findByRole('button', { name: '重试' }))
  expect(await dialog.findByText('Mei')).toBeVisible()
  expect(getComputedStyle(dialog.getByText('R')).backgroundColor).toBe(cardColor)
  for (const text of ['Full description', 'v1.2', 'Design', 'UI', 'charts', 'Getting started']) {
    expect(dialog.getAllByText(text)[0]).toBeVisible()
  }
  const paragraph = dialog.getByText(/Next line/)
  expect(getComputedStyle(paragraph).whiteSpace).toBe('pre-line')
  expect(paragraph.textContent).toContain('charts.\nNext line.')
  expect(dialog.getAllByRole('listitem')).toHaveLength(2)
  await user.click(dialog.getByRole('button', { name: '显示原文' }))
  expect(dialog.getByText(/## Getting started/).textContent).toBe(guide)
  await user.click(dialog.getByRole('button', { name: '安装' }))
  await waitFor(() =>
    expect(cacheService.getPersist('skills.skillhub.descriptions')['skillhub:report@v1.2']).toBe('Full description')
  )
})
