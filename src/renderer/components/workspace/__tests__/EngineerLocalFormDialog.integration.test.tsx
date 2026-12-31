/**
 * 本地工程师创建/编辑弹窗 —— 真实 UI 集成测试（P0）
 *
 * 与同目录 `EngineerLocalFormDialog.test.ts`（纯函数单测）互补：本文件使用真实
 * `@cherrystudio/ui`（Radix Tabs/Dialog、真实 react-hook-form），使用数据 hooks 和 IPC 替身，
 * 以真实 DOM 交互验证 F1 创建表单 / F2 创建保存 / F7 引导问题 / F8 模板润色的 P0 路径。
 *
 * 对应用例：LE-F1-01/02/03/04/07、LE-F2-01/02/03/04、LE-F7-01/02/03、LE-F8-01/02/03
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// 恢复真实 UI 组件库（renderer.setup.ts 中为全局轻量替身，Tabs 被摊平，无法验证页签切换）
vi.unmock('@cherrystudio/ui')
vi.mock('@renderer/hooks/useTheme', () => ({ useTheme: () => ({ theme: 'light' }) }))

const hookMocks = vi.hoisted(() => ({
  defaultModel: { id: 'test-model-id', name: '默认模型' } as { id: string; name: string } | null,
  skills: [] as unknown[]
}))

vi.mock('@renderer/hooks/useModel', () => ({
  useDefaultModel: () => ({ defaultModel: hookMocks.defaultModel })
}))
vi.mock('@renderer/hooks/useSkills', () => ({
  useInstalledSkills: () => ({ skills: hookMocks.skills, loading: false }),
  useReconcileSkillsOnOpen: () => undefined
}))
vi.mock('@renderer/hooks/useMcpServer', () => ({
  useMcpServers: () => ({ mcpServers: [], isLoading: false })
}))
vi.mock('@renderer/hooks/useMcpRuntimeStatus', () => ({
  useMcpRuntimeStatusMap: () => ({})
}))
vi.mock('@renderer/components/Avatar/AvatarCropPopup', () => ({
  AvatarCropPopup: { show: vi.fn() }
}))

import {
  EngineerLocalFormDialog,
  type EngineerLocalFormInitialValues,
  type EngineerLocalFormValues
} from '@renderer/components/workspace/EngineerLocalFormDialog'
import { toast } from '@renderer/services/toast'

/**
 * Radix Tabs 的 TabsTrigger 在 `onMouseDown`（左键）或 Enter/空格键时切换页签，
 * `fireEvent.click` 不会触发；这里统一用 mouseDown 模拟真实用户切页。
 */
const clickTab = (name: string | RegExp) => {
  const tab = screen.getByRole('tab', { name })
  fireEvent.mouseDown(tab, { button: 0 })
  return tab
}

const fillBasicInfo = (name: string, description: string) => {
  fireEvent.change(screen.getByLabelText(/^工程师名称/), { target: { value: name } })
  fireEvent.change(screen.getByLabelText(/^能力简介/), { target: { value: description } })
}

const switchToPromptTab = () => clickTab('提示词')

const getPromptInput = () => screen.getByLabelText(/^角色与身份提示词/)

const fillPrompt = (prompt: string) => {
  switchToPromptTab()
  fireEvent.change(getPromptInput(), { target: { value: prompt } })
}

const switchToGuideTab = () => clickTab(/^引导问题/)

const fillGuideQuestion = (index: number, value: string) => {
  fireEvent.change(screen.getByLabelText(new RegExp(`^引导问题 ${index}`)), { target: { value } })
}

const addGuideQuestion = () => fireEvent.click(screen.getByRole('button', { name: /添加引导问题/ }))

const submitForm = async () => {
  await act(async () => {
    fireEvent.submit(screen.getByRole('button', { name: '保存到本地' }).closest('form')!)
  })
}

const renderDialog = async (overrides: Partial<React.ComponentProps<typeof EngineerLocalFormDialog>> = {}) => {
  const onSubmit = vi.fn<(values: EngineerLocalFormValues) => Promise<void> | void>().mockResolvedValue(undefined)
  const onOpenChange = vi.fn()
  const utils = render(<EngineerLocalFormDialog open onOpenChange={onOpenChange} onSubmit={onSubmit} {...overrides} />)
  await screen.findByRole('dialog')
  return { onSubmit, onOpenChange, ...utils }
}

beforeAll(async () => {
  const { initI18n } = await import('@renderer/i18n/resolver')
  await initI18n()
})

beforeEach(() => {
  vi.clearAllMocks()
  hookMocks.skills = []
  hookMocks.defaultModel = { id: 'test-model-id', name: '默认模型' }
})

describe('EngineerLocalFormDialog · F1 创建表单（真实 UI）', () => {
  it('LE-F1-01 打开新建弹窗展示标题与 4 个页签，默认停留在基本信息', async () => {
    await renderDialog()
    expect(screen.getByRole('heading', { name: '新建工程师（本地）' })).toBeInTheDocument()
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent?.replace(/\d+$/u, '').trim())).toEqual([
      '基本信息',
      '提示词',
      '引导问题',
      '技能与连接器'
    ])
    expect(tabs[0]).toHaveAttribute('data-state', 'active')
    expect(screen.getByLabelText(/^工程师名称/)).toBeVisible()
  })

  it('LE-F1-02 切换页签不丢失已填内容', async () => {
    await renderDialog()
    fillBasicInfo('  页签保留工程师  ', '验证切页后内容仍在')
    switchToPromptTab()
    fireEvent.change(getPromptInput(), { target: { value: '角色提示词 A' } })
    switchToGuideTab()
    addGuideQuestion()
    fillGuideQuestion(1, '第一条引导问题')
    clickTab('基本信息')
    expect(screen.getByLabelText(/^工程师名称/)).toHaveValue('  页签保留工程师  ')
    expect(screen.getByLabelText(/^能力简介/)).toHaveValue('验证切页后内容仍在')
    switchToPromptTab()
    expect(getPromptInput()).toHaveValue('角色提示词 A')
    switchToGuideTab()
    expect(screen.getByLabelText('引导问题 1')).toHaveValue('第一条引导问题')
  })

  it('LE-F1-03 取消不触发提交并关闭弹窗', async () => {
    const { onSubmit, onOpenChange } = await renderDialog()
    fillBasicInfo('不应保存的工程师', '不应保存的简介')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('LE-F1-04 编辑模式回填初始值并展示编辑标题；暂不展示版本号；不展示「填入完整示例」', async () => {
    const initialValues: EngineerLocalFormInitialValues = {
      avatar: '📐',
      name: '既有本地工程师',
      description: '既有简介',
      prompt: '既有角色提示词',
      guideQuestions: ['既有引导问题'],
      skillIds: [],
      mcpServerIds: [],
      modelId: 'existing-model' as never,
      agentType: 'pi-durable',
      permissionMode: 'default',
      version: '1.0.3',
      updatedAt: '2026-12-30T10:00:00.000Z'
    }
    await renderDialog({ mode: 'edit', initialValues })
    expect(screen.getByRole('heading', { name: '编辑工程师（本地）' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^工程师名称/)).toHaveValue('既有本地工程师')
    // 12-31 产品决策：本地工程师暂不展示版本（即使 initialValues.version 存在也不渲染 v{version}）
    expect(screen.queryByText(/^v\d+\.\d+\.\d+$/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /填入完整示例/ })).not.toBeInTheDocument()
  })

  it('LE-F1-07 上传头像超 2MB 时提示错误且不写入头像数据', async () => {
    const { onSubmit } = await renderDialog()
    const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' })
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await act(async () => {
      fireEvent.change(input, { target: { files: [oversized] } })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('2 MB')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('EngineerLocalFormDialog · F2 创建保存（真实 UI）', () => {
  it('LE-F2-01 最小合法输入提交：写入默认模型、非空引导问题与空资源绑定', async () => {
    const { onSubmit } = await renderDialog()
    fillBasicInfo('最小合法工程师', '最小合法简介')
    fillPrompt('最小合法角色提示词')
    switchToGuideTab()
    addGuideQuestion()
    fillGuideQuestion(1, '最小合法引导问题')
    await submitForm()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    const values = onSubmit.mock.calls[0][0]
    expect(values).toMatchObject({
      name: '最小合法工程师',
      description: '最小合法简介',
      prompt: '最小合法角色提示词',
      guideQuestions: ['最小合法引导问题'],
      modelId: 'test-model-id',
      skillIds: [],
      mcpServerIds: []
    })
    expect(values.avatarImage).toBeNull()
  })

  it('LE-F2-02 提交时对名称/简介/提示词/引导问题做 trim', async () => {
    const { onSubmit } = await renderDialog()
    fillBasicInfo('  带空格的工程师  ', '  带空格的简介  ')
    fillPrompt('  带空格的提示词  ')
    switchToGuideTab()
    addGuideQuestion()
    fillGuideQuestion(1, '  带空格的引导问题  ')
    await submitForm()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    const values = onSubmit.mock.calls[0][0]
    expect(values.name).toBe('带空格的工程师')
    expect(values.description).toBe('带空格的简介')
    expect(values.prompt).toBe('带空格的提示词')
    expect(values.guideQuestions).toEqual(['带空格的引导问题'])
  })

  it('LE-F2-03 缺少必填项时逐项提示并阻止提交', async () => {
    const { onSubmit } = await renderDialog()
    await submitForm()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toBe('请输入工程师名称')
    fillBasicInfo('有名称的工程师', '有简介')
    await submitForm()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    expect(String(vi.mocked(toast.error).mock.calls[1][0])).toBe('请输入提示词')
    fillPrompt('补齐提示词')
    await submitForm()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(3))
    expect(String(vi.mocked(toast.error).mock.calls[2][0])).toBe('至少填写 1 条引导问题')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('LE-F2-04 无默认模型时阻止提交并提示先配置模型', async () => {
    hookMocks.defaultModel = null
    const { onSubmit } = await renderDialog()
    fillBasicInfo('无默认模型工程师', '无默认模型简介')
    fillPrompt('无默认模型提示词')
    switchToGuideTab()
    addGuideQuestion()
    fillGuideQuestion(1, '无默认模型引导问题')
    await submitForm()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toBe('当前没有可用的默认模型，请先配置模型')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('EngineerLocalFormDialog · F7 引导问题（真实 UI）', () => {
  it('LE-F7-01 最多添加 3 条，达到上限后「添加」按钮禁用', async () => {
    await renderDialog()
    switchToGuideTab()
    addGuideQuestion()
    fillGuideQuestion(1, '引导问题一')
    addGuideQuestion()
    fillGuideQuestion(2, '引导问题二')
    addGuideQuestion()
    fillGuideQuestion(3, '引导问题三')
    expect(screen.getByLabelText('引导问题 3')).toBeVisible()
    expect(screen.getByRole('button', { name: /添加引导问题/ })).toBeDisabled()
    expect(screen.queryByLabelText('引导问题 4')).not.toBeInTheDocument()
  })

  it('LE-F7-02 重复或超长引导问题阻止提交并提示', async () => {
    const { onSubmit } = await renderDialog()
    fillBasicInfo('引导问题校验工程师', '引导问题校验简介')
    fillPrompt('引导问题校验提示词')
    switchToGuideTab()
    addGuideQuestion()
    fillGuideQuestion(1, '重复的引导问题')
    addGuideQuestion()
    fillGuideQuestion(2, '重复的引导问题')
    await submitForm()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toBe('引导问题不能重复')
    // fireEvent.change 绕过浏览器 maxLength 键入截断（等价于粘贴超长内容），
    // 此时必须由 validateEngineerGuideQuestions 的长度校验兜底拦截提交。
    const tooLong = '一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十'
    fillGuideQuestion(1, tooLong)
    fillGuideQuestion(2, '不重复的引导问题')
    expect(screen.getByLabelText(/^引导问题 1/)).toHaveAttribute('maxlength', '30')
    await submitForm()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    expect(String(vi.mocked(toast.error).mock.calls[1][0])).toBe('每条引导问题不能超过 30 个字')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('LE-F7-03 页签徽标实时反映非空引导问题数量', async () => {
    await renderDialog()
    switchToGuideTab()
    const guideTab = screen.getByRole('tab', { name: /引导问题/ })
    expect(guideTab.textContent).toMatch(/引导问题\s*0$/)
    addGuideQuestion()
    fillGuideQuestion(1, '第一条')
    await waitFor(() => expect(guideTab.textContent).toMatch(/引导问题\s*1$/))
    addGuideQuestion()
    fillGuideQuestion(2, '第二条')
    await waitFor(() => expect(guideTab.textContent).toMatch(/引导问题\s*2$/))
    fillGuideQuestion(2, '   ')
    await waitFor(() => expect(guideTab.textContent).toMatch(/引导问题\s*1$/))
  })

  it('LE-F7-04 只填空白引导问题等同于未填写，提交被阻止', async () => {
    const { onSubmit } = await renderDialog()
    fillBasicInfo('空白引导问题工程师', '空白引导问题简介')
    fillPrompt('空白引导问题提示词')
    switchToGuideTab()
    addGuideQuestion()
    fillGuideQuestion(1, '   ')
    await submitForm()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toBe('至少填写 1 条引导问题')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('EngineerLocalFormDialog · F8 模板与润色（真实 UI）', () => {
  it('LE-F8-01 套用模板一键填入名称、简介、提示词与引导问题', async () => {
    const { onSubmit } = await renderDialog()
    fillBasicInfo('模板工程师', '模板简介')
    switchToPromptTab()
    fireEvent.click(screen.getByRole('button', { name: /来料质检/u }))
    clickTab('基本信息')
    expect(screen.getByLabelText(/^工程师名称/)).toHaveValue('模板工程师')
    expect(screen.getByLabelText(/^能力简介/)).toHaveValue('模板简介')
    switchToPromptTab()
    expect((getPromptInput() as HTMLTextAreaElement).value).toContain('资深来料质量检验工程师')
    switchToGuideTab()
    expect(screen.getByLabelText('引导问题 1')).toHaveValue('整理本批来料检验表中的超差样件与行号')
    expect(screen.getByLabelText('引导问题 2')).toHaveValue('按供应商统计近三批不合格项目分布')
    expect(screen.queryByLabelText('引导问题 3')).not.toBeInTheDocument()
    await submitForm()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].guideQuestions).toEqual([
      '整理本批来料检验表中的超差样件与行号',
      '按供应商统计近三批不合格项目分布'
    ])
  })

  it('LE-F8-02 「填入完整示例」填齐全部必填项，可直接提交', async () => {
    const { onSubmit } = await renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /填入完整示例/ }))
    expect(screen.getByLabelText(/^工程师名称/)).toHaveValue('我的来料质检工程师')
    await submitForm()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: '我的来料质检工程师',
      prompt: expect.stringContaining('资深来料质量检验工程师'),
      guideQuestions: expect.arrayContaining(['整理本批来料检验表中的超差样件与行号'])
    })
  })

  it('LE-F8-03 提示词润色：无输入时禁止发送，模型结果回填并截断到 1500 字', async () => {
    const { onSubmit } = await renderDialog()
    switchToPromptTab()
    expect(screen.getByRole('button', { name: '提示词润色' })).toBeDisabled()
    clickTab('基本信息')
    fillBasicInfo('我的质量工程师', '负责质量分析')
    switchToPromptTab()

    // 在预加载 IPC 边界返回超长模型结果，验证表单回填时执行长度限制。
    const modelOutput = `【角色身份】质量工程师\n${'逐项核对质量指标。'.repeat(200)}`
    vi.mocked(window.api.ipcApi.request).mockResolvedValueOnce({ ok: true, data: { text: modelOutput } })
    const polishButton = screen.getByRole('button', { name: '提示词润色' })
    expect(polishButton).toBeEnabled()
    await act(async () => fireEvent.click(polishButton))
    expect(window.api.ipcApi.request).toHaveBeenCalledWith(
      'ai.text.generate',
      expect.objectContaining({ uniqueModelId: 'test-model-id', prompt: '负责质量分析' })
    )
    expect(getPromptInput()).toHaveValue(modelOutput.slice(0, 1500))
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
