// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { MockUseDataApiUtils } from '@test-mocks/renderer/useDataApi'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { toast } from '@renderer/services/toast'
import type { SkillCatalogResponse } from '@shared/data/api/schemas/skillCatalog'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { resolvedLanguage: 'zh-CN' },
    t: (key: string, options?: { name?: string }) =>
      ({
        'workspace.skill_catalog.all': '全部',
        'workspace.skill_catalog.universal': '全行业',
        'workspace.skill_catalog.name_conflict': '名称冲突',
        'workspace.skill_catalog.name_conflict_title': '无法安装推荐技能',
        'workspace.skill_catalog.name_conflict_description': `${options?.name ?? ''} 与已安装技能使用了相同的文件夹名称。`,
        'workspace.skill_catalog.name_conflict_action': '查看已安装技能',
        'workspace.skill_catalog.name_conflict_cancel': '稍后处理',
        'workspace.skill_catalog.basic_info': '基本信息',
        'workspace.skill_catalog.version': '版本',
        'workspace.skill_catalog.install': `安装 ${options?.name ?? ''}`,
        'settings.skills.install': '安装',
        'settings.skills.installFailed': `${options?.name ?? ''} 安装失败`
      })[key] ?? key
  })
}))

// MEA: 组件安装成功后会调用 useInvalidateSkills() 刷新"我的安装"列表缓存；mock 掉避免拉起真实 SWR/IPC 链路
vi.mock('@renderer/hooks/useSkills', () => ({
  useInvalidateSkills: () => vi.fn(async () => {})
}))

import { RecommendedSkillCatalogView } from '../RecommendedSkillCatalogView'

const catalog: SkillCatalogResponse = {
  industries: [],
  professionalDimensions: [],
  skills: [
    {
      id: 'browser-use',
      name: '浏览器使用',
      description: '浏览器自动化技能',
      version: '1.0.0',
      industryScope: 'universal',
      industries: [],
      professionalDimensions: [],
      logoUrl: null,
      installState: 'name-conflict',
      installedSkillId: null,
      conflictingInstalledSkillId: 'installed-skill'
    }
  ]
}

describe('RecommendedSkillCatalogView', () => {
  beforeEach(() => {
    MockUseDataApiUtils.resetMocks()
    MockUseDataApiUtils.mockQueryData('/skill-catalog', catalog)
  })

  afterEach(cleanup)

  it('places independent CMES groups before universal and filters their cards', async () => {
    const user = userEvent.setup()
    const groups = [
      { code: 'cmes-office', name: '办公管理' },
      { code: 'cmes-academic', name: '学术助手' }
    ]
    MockUseDataApiUtils.mockQueryData('/skill-catalog', {
      ...catalog,
      industries: [...groups, { code: 'aerospace', name: '航空航天' }],
      skills: [
        catalog.skills[0],
        ...groups.map((group, i) => ({
          ...catalog.skills[0],
          id: group.code,
          name: i ? '学术润色' : '公文起草',
          industryScope: 'specific' as const,
          industries: [group],
          installState: 'installed' as const
        }))
      ]
    })
    render(<RecommendedSkillCatalogView search="" onViewInstalled={vi.fn()} />)
    const tabs = screen.getAllByRole('button').slice(0, 5)
    expect(tabs.map((tab) => tab.textContent)).toEqual(['全部', '办公管理', '学术助手', '全行业', '航空航天'])
    const cards = () => screen.getAllByText(/^(公文起草|学术润色|浏览器使用)$/).map((el) => el.textContent)
    expect(cards()).toEqual(['公文起草', '学术润色', '浏览器使用'])
    await user.click(tabs[1])
    expect(cards()).toEqual(['公文起草'])
    await user.click(tabs[2])
    expect(cards()).toEqual(['学术润色'])
    await user.click(tabs[3])
    expect(cards()).toEqual(['浏览器使用'])
  })

  it('explains a folder-name conflict without attempting installation and links to installed skills', async () => {
    const user = userEvent.setup()
    const installTrigger = vi.fn()
    const onViewInstalled = vi.fn()
    MockUseDataApiUtils.mockMutationWithTrigger('POST', '/skill-catalog/:catalogSkillId/install', installTrigger)
    render(<RecommendedSkillCatalogView search="" onViewInstalled={onViewInstalled} />)

    await user.click(screen.getByRole('button', { name: '名称冲突' }))

    expect(screen.getByRole('dialog')).toHaveTextContent('无法安装推荐技能')
    expect(screen.getByRole('dialog')).toHaveTextContent('浏览器使用 与已安装技能使用了相同的文件夹名称。')
    expect(installTrigger).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '查看已安装技能' }))
    expect(onViewInstalled).toHaveBeenCalledOnce()
  })

  it('refreshes the catalog after a failed install so the card flips to the conflict warning', async () => {
    const user = userEvent.setup()
    const notInstalled: SkillCatalogResponse = {
      industries: [],
      professionalDimensions: [],
      skills: [
        {
          id: 'browser-use',
          name: '浏览器使用',
          description: '浏览器自动化技能',
          version: '1.0.0',
          industryScope: 'universal',
          industries: [],
          professionalDimensions: [],
          logoUrl: null,
          installState: 'not-installed',
          installedSkillId: null,
          conflictingInstalledSkillId: null
        }
      ]
    }
    const installTrigger = vi.fn().mockRejectedValue(new Error('refusing to overwrite'))
    MockUseDataApiUtils.mockMutationWithTrigger('POST', '/skill-catalog/:catalogSkillId/install', installTrigger)

    const refetch = vi.fn(async () => {
      MockUseDataApiUtils.mockQueryResult('/skill-catalog', { data: catalog })
    })
    MockUseDataApiUtils.mockQueryResult('/skill-catalog', { data: notInstalled, refetch })
    render(<RecommendedSkillCatalogView search="" onViewInstalled={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: `安装 ${notInstalled.skills[0].name}` }))

    await waitFor(() => expect(refetch).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: '名称冲突' })).toBeInTheDocument())
    expect(toast.error).toHaveBeenCalled()
  })
})
