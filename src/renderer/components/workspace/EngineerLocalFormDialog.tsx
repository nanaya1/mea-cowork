import {
  Boxes,
  CalendarClock,
  Camera,
  Calculator,
  ChevronDown,
  Clock3,
  DraftingCompass,
  Eye,
  HardDrive,
  X,
  ScanLine,
  Search,
  Sparkles,
  Zap,
  Wrench
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Form,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea
} from '@cherrystudio/ui'
import { cn } from '@cherrystudio/ui/lib/utils'
import { AvatarCropPopup } from '@renderer/components/Avatar/AvatarCropPopup'
import {
  getMcpConnectorStatusLabel,
  getMcpAuthorizationLabel,
  getMcpRuntimeStatusLabel,
  type McpRuntimeStatusState
} from '@renderer/components/resourceCatalog/dialogs/components/mcpCapabilityMetadata'
import type { ResourceCreateWizardFormValues } from '@renderer/components/resourceCatalog/dialogs/create'
import { useMcpRuntimeStatusMap } from '@renderer/hooks/useMcpRuntimeStatus'
import { useMcpServers } from '@renderer/hooks/useMcpServer'
import { useDefaultModel } from '@renderer/hooks/useModel'
import { useInstalledSkills, useReconcileSkillsOnOpen } from '@renderer/hooks/useSkills'
import i18n from '@renderer/i18n/resolver'
import { ipcApi } from '@renderer/ipc'
import { toast } from '@renderer/services/toast'
import { blobToDataUrl } from '@renderer/utils/image'
import { AGENT_RUNTIME_CAPABILITIES } from '@shared/ai/agentRuntimeCapabilities'
import type { AgentPermissionMode } from '@shared/data/api/schemas/agents'
import { getSkillDisplayName } from '@shared/data/api/schemas/skills'
import type { InstalledSkill } from '@shared/data/api/schemas/skills'
import type { AgentType } from '@shared/data/types/agent'
import type { McpServer } from '@shared/data/types/mcpServer'
import type { UniqueModelId } from '@shared/data/types/model'
import { isBrowserMcpServer } from '@shared/utils/mcp'
import { isRuntimeBuiltinSkill } from '@shared/utils/skill'

const ENGINEER_NAME_MAX = 24
const ENGINEER_DESCRIPTION_MAX = 120
const GUIDE_QUESTION_MAX = 30
const GUIDE_QUESTION_SLOTS = 3
const MAX_ENGINEER_AVATAR_BYTES = 2 * 1024 * 1024
const ENGINEER_AVATAR_DIMENSION = 256

const ENGINEER_AVATAR_OPTIONS = [
  // label 作为 i18n key 的中文兜底，渲染时经 ENGINEER_AVATAR_LABEL_KEYS 映射后 t() 翻译
  {
    value: '🧪',
    label: '检验',
    labelKey: 'engineerLocalAvatarInspect',
    icon: ScanLine,
    className: 'bg-[#d9f3eb] text-[#16a34a]'
  },
  {
    value: '📐',
    label: '设计',
    labelKey: 'engineerLocalAvatarDesign',
    icon: DraftingCompass,
    className: 'bg-[#e2e7ff] text-[#4564ff]'
  },
  {
    value: '📅',
    label: '计划',
    labelKey: 'engineerLocalAvatarPlan',
    icon: CalendarClock,
    className: 'bg-[#eee5ff] text-[#8855df]'
  },
  {
    value: '🛠️',
    label: '运维',
    labelKey: 'engineerLocalAvatarOps',
    icon: Wrench,
    className: 'bg-[#ffe7dc] text-[#fa662b]'
  },
  {
    value: '🧱',
    label: '工艺',
    labelKey: 'engineerLocalAvatarProcess',
    icon: Boxes,
    className: 'bg-[#daf1e3] text-[#16a34a]'
  },
  {
    value: '🧮',
    label: '成本',
    labelKey: 'engineerLocalAvatarCost',
    icon: Calculator,
    className: 'bg-[#ffebf1] text-[#d94576]'
  }
] as const
const DEFAULT_ENGINEER_AVATAR = ENGINEER_AVATAR_OPTIONS[0].value

const ENGINEER_PROMPT_TEMPLATES = [
  {
    id: 'qc',
    label: '来料质检',
    sub: '超差项核对',
    avatar: '🧪',
    name: '我的来料质检工程师',
    description: '从供应商检验记录表中识别超差样件，标注行号与待复测清单。',
    prompt:
      '你是资深来料质量检验工程师，负责核对供应商批次检验表与工程图公差要求。请严格依据原表判定列出超差样件与行号，不臆测未测根因，缺失信息标注待复测。',
    guides: ['整理本批来料检验表中的超差样件与行号', '按供应商统计近三批不合格项目分布']
  },
  {
    id: 'schedule',
    label: '车间排产',
    sub: '急单排班',
    avatar: '📅',
    name: '我的车间排产工程师',
    description: '结合订单交期、工时与班次约束输出建议排产表，标出延期风险。',
    prompt:
      '你是离散制造车间排产工程师，擅长依据订单交期、设备产能与班次安排工序顺序。请输出清晰的建议排班表，并重点标出瓶颈设备与可能延期的急单。',
    guides: ['把本周急单优先排到白班并标出延期风险', '按设备工时负荷识别本周产能瓶颈工序']
  },
  {
    id: 'maintenance',
    label: '设备点检',
    sub: '巡检排查',
    avatar: '🛠️',
    name: '我的设备点检工程师',
    description: '根据运行告警和停机窗口整理现场点检顺序与安全注意事项。',
    prompt:
      '你是工厂设备点检与维护工程师，擅长结合设备历史异常与停机计划制定现场排查步骤。回答需优先提示停机挂牌等安全事项，并给出可勾选的巡检表。',
    guides: ['整理主轴温升异常的现场排查优先顺序', '结合周末停机窗口生成加工中心点检表']
  },
  {
    id: 'cost',
    label: 'BOM 成本',
    sub: '分项报价',
    avatar: '🧮',
    name: '我的 BOM 成本核算工程师',
    description: '按 BOM 清单、加工工时与费率拆分零件成本并标出缺失单价项。',
    prompt:
      '你是制造报价与成本核算工程师，擅长依据 BOM 物料、机加工时和外协费率拆分零件制造成本。输出分项明细表，对缺失单价或假设口径明确标注。',
    guides: ['按材料加工外协三项拆分零件制造成本', '对比两版 BOM 变化引起的材料成本差异']
  }
] as const

type EngineerLocalFormState = ResourceCreateWizardFormValues

export type EngineerLocalFormValues = {
  avatar: string
  avatarImage: Uint8Array<ArrayBuffer> | null
  name: string
  description: string
  prompt: string
  guideQuestions: string[]
  skillIds: string[]
  mcpServerIds: string[]
  modelId: UniqueModelId
  agentType: AgentType
  permissionMode: AgentPermissionMode
  skillUpdates?: { skillId: string; isEnabled: boolean }[]
}

export type EngineerLocalFormInitialValues = Partial<EngineerLocalFormValues> & {
  avatarImage?: Uint8Array<ArrayBuffer> | null
  avatarImageUrl?: string
  version?: string
  updatedAt?: string
}

type EngineerLocalFormDialogProps = {
  open: boolean
  mode?: 'create' | 'edit'
  initialValues?: EngineerLocalFormInitialValues
  isSubmitting?: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: EngineerLocalFormValues) => Promise<void> | void
}

function defaultFormValues(initial?: EngineerLocalFormInitialValues): EngineerLocalFormState {
  const agentType: AgentType = initial?.agentType ?? 'pi-durable'
  return {
    avatar: initial?.avatar ?? DEFAULT_ENGINEER_AVATAR,
    avatarImage: initial?.avatarImage
      ? { data: initial.avatarImage, previewUrl: initial.avatarImageUrl ?? '' }
      : initial?.avatarImageUrl
        ? { data: new Uint8Array<ArrayBuffer>(new ArrayBuffer(0)), previewUrl: initial.avatarImageUrl }
        : null,
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    agentType,
    permissionMode: initial?.permissionMode ?? AGENT_RUNTIME_CAPABILITIES[agentType].createDefaults.permissionMode,
    modelId: initial?.modelId ?? null,
    prompt: initial?.prompt ?? '',
    knowledgeBaseIds: [],
    skillIds: initial?.skillIds ?? [],
    mcpServerIds: initial?.mcpServerIds ?? [],
    enableWebSearch: false,
    disabledTools: [],
    channels: [],
    languageMode: 'inherit',
    languageCustom: '',
    heartbeatEnabled: false,
    heartbeatInterval: 30,
    heartbeatTimeoutMinutes: 5,
    envVarsText: ''
  }
}

export function normalizeEngineerGuideQuestions(values: readonly string[]) {
  return values.map((value) => value.trim()).filter(Boolean)
}

export function validateEngineerGuideQuestions(
  values: readonly string[],
  t?: EngineerLocalFormTranslate
): string | null {
  const questions = normalizeEngineerGuideQuestions(values)
  if (questions.length < 1 || questions.length > GUIDE_QUESTION_SLOTS) {
    // 原 hardcoded 文案保留备查：return '至少填写 1 条引导问题'
    return t
      ? t('workspace.resources.engineerLocalGuideMin', { defaultValue: '至少填写 1 条引导问题' })
      : '至少填写 1 条引导问题'
  }
  if (questions.some((question) => question.length > GUIDE_QUESTION_MAX)) {
    // 原 hardcoded 文案保留备查：return `每条引导问题不能超过 ${GUIDE_QUESTION_MAX} 个字`
    return t
      ? t('workspace.resources.engineerLocalGuideMax', {
          defaultValue: '每条引导问题不能超过 {{max}} 个字',
          max: GUIDE_QUESTION_MAX
        })
      : `每条引导问题不能超过 ${GUIDE_QUESTION_MAX} 个字`
  }
  if (new Set(questions).size !== questions.length) {
    // 原 hardcoded 文案保留备查：return '引导问题不能重复'
    return t
      ? t('workspace.resources.engineerLocalGuideDuplicate', { defaultValue: '引导问题不能重复' })
      : '引导问题不能重复'
  }
  return null
}

/**
 * i18n 翻译函数的最小类型约束，避免为纯校验函数引入 react-i18next 的完整 TFunction 类型。
 */
type EngineerLocalFormTranslate = (key: string, options?: Record<string, unknown>) => string

async function prepareEngineerAvatar(file: File): Promise<Uint8Array<ArrayBuffer> | null> {
  if (file.size > MAX_ENGINEER_AVATAR_BYTES) {
    // 原 hardcoded 文案保留备查：toast.error('头像文件不能超过 2 MB')
    toast.error(i18n.t('workspace.resources.engineerLocalAvatarTooLarge', { defaultValue: '头像文件不能超过 2 MB' }))
    return null
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    // 原 hardcoded 文案保留备查：toast.error('头像仅支持 PNG、JPG 或 WebP')
    toast.error(i18n.t('workspace.resources.engineerLocalAvatarType', { defaultValue: '头像仅支持 PNG、JPG 或 WebP' }))
    return null
  }
  const area = await AvatarCropPopup.show({ file, shape: 'square' })
  if (!area) return null
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = ENGINEER_AVATAR_DIMENSION
    canvas.height = ENGINEER_AVATAR_DIMENSION
    const context = canvas.getContext('2d')
    // 原 hardcoded 文案保留备查：throw new Error('无法处理头像')
    if (!context)
      throw new Error(i18n.t('workspace.resources.engineerLocalAvatarProcessFailed', { defaultValue: '无法处理头像' }))
    context.drawImage(
      bitmap,
      area.x,
      area.y,
      area.width,
      area.height,
      0,
      0,
      ENGINEER_AVATAR_DIMENSION,
      ENGINEER_AVATAR_DIMENSION
    )
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp'))
    // 原 hardcoded 文案保留备查：throw new Error('无法处理头像')
    if (!blob)
      throw new Error(i18n.t('workspace.resources.engineerLocalAvatarProcessFailed', { defaultValue: '无法处理头像' }))
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    bitmap.close()
  }
}

function EngineerAvatarField({ form, disabled }: { form: UseFormReturn<EngineerLocalFormState>; disabled?: boolean }) {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const avatar = useWatch({ control: form.control, name: 'avatar' })
  const avatarImage = useWatch({ control: form.control, name: 'avatarImage' })
  const preview = avatarImage?.previewUrl || undefined
  const selectedOption = ENGINEER_AVATAR_OPTIONS.find((option) => option.value === avatar)
  const SelectedIcon = selectedOption?.icon

  const onUpload = async (file: File) => {
    setPending(true)
    try {
      const data = await prepareEngineerAvatar(file)
      if (!data) return
      const previewUrl = await blobToDataUrl(new Blob([data], { type: 'image/webp' }))
      form.setValue('avatarImage', { data, previewUrl }, { shouldDirty: true })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative mr-1 shrink-0">
          <div className="relative origin-left scale-[0.7] -mr-[25px]">
            <button
              type="button"
              aria-label={t('workspace.resources.engineerLocalAvatarUpload', { defaultValue: '上传工程师头像' })}
              disabled={disabled || pending}
              onClick={() => inputRef.current?.click()}
              className="grid size-21 min-h-0 place-items-center overflow-hidden rounded-[28%] border-0 bg-background p-0 text-foreground shadow-sm transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50">
              {preview ? (
                <img src={preview} alt="" className="size-full object-cover" draggable={false} />
              ) : SelectedIcon && selectedOption ? (
                <span className={cn('grid size-full place-items-center', selectedOption.className)}>
                  <SelectedIcon className="size-10" strokeWidth={1.8} />
                </span>
              ) : (
                <span className="text-[42px] leading-none">{avatar || DEFAULT_ENGINEER_AVATAR}</span>
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              disabled={disabled || pending}
              accept="image/png, image/jpeg, image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void onUpload(file)
              }}
            />
            <span className="pointer-events-none absolute right-0 bottom-0 grid size-7 translate-x-1/4 translate-y-1/4 place-items-center rounded-full border-2 border-background bg-background text-muted-foreground shadow-sm">
              <Camera className="size-4" />
            </span>
          </div>
        </div>
        {ENGINEER_AVATAR_OPTIONS.map((option) => {
          const Icon = option.icon
          const selected = selectedOption?.value === option.value && !preview
          // 头像预设 label 的 i18n key 映射：使用字面量 key 以满足 i18n/no-template-in-t 规则
          const ariaLabel = {
            engineerLocalAvatarInspect: t('workspace.resources.engineerLocalAvatarInspect', { defaultValue: '检验' }),
            engineerLocalAvatarDesign: t('workspace.resources.engineerLocalAvatarDesign', { defaultValue: '设计' }),
            engineerLocalAvatarPlan: t('workspace.resources.engineerLocalAvatarPlan', { defaultValue: '计划' }),
            engineerLocalAvatarOps: t('workspace.resources.engineerLocalAvatarOps', { defaultValue: '运维' }),
            engineerLocalAvatarProcess: t('workspace.resources.engineerLocalAvatarProcess', { defaultValue: '工艺' }),
            engineerLocalAvatarCost: t('workspace.resources.engineerLocalAvatarCost', { defaultValue: '成本' })
          }[option.labelKey]
          return (
            <button
              key={option.value}
              type="button"
              aria-label={ariaLabel}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => {
                form.setValue('avatar', option.value, { shouldDirty: true })
                form.setValue('avatarImage', null, { shouldDirty: true })
              }}
              className={cn(
                'grid size-9 place-items-center rounded-[10px] border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                option.className,
                selected
                  ? 'border-foreground ring-2 ring-foreground/10'
                  : 'border-transparent hover:border-foreground/30'
              )}>
              <Icon className="size-5" strokeWidth={1.8} />
            </button>
          )
        })}
      </div>
      {/* 原 hardcoded 文案保留备查：支持 PNG、JPG、WebP，最大 2 MB，裁剪后保存为 256×256 */}
      <p className="text-muted-foreground text-xs">
        {t('workspace.resources.engineerLocalAvatarHint', {
          defaultValue: '支持 PNG、JPG、WebP，最大 2 MB，裁剪后保存为 256×256'
        })}
      </p>
    </div>
  )
}

function EngineerLivePreview({
  form,
  version,
  updatedAt
}: {
  form: UseFormReturn<EngineerLocalFormState>
  version: string
  updatedAt?: string
}) {
  const { t } = useTranslation()
  const name = useWatch({ control: form.control, name: 'name' })
  const description = useWatch({ control: form.control, name: 'description' })
  const avatar = useWatch({ control: form.control, name: 'avatar' })
  const avatarImage = useWatch({ control: form.control, name: 'avatarImage' })
  const option = ENGINEER_AVATAR_OPTIONS.find((candidate) => candidate.value === avatar)
  const fallbackOption = option ?? ENGINEER_AVATAR_OPTIONS[3]
  const Icon = fallbackOption.icon
  const date = updatedAt?.slice(0, 10) || new Date().toISOString().slice(0, 10)
  // 12-31 产品决策：本地工程师暂不展示版本；保留 version 入参以便恢复展示时只需取消 JSX 注释
  void version

  return (
    <aside className="rounded-2xl border border-border bg-muted/20 p-4">
      <div className="mb-3 flex items-center gap-2 font-semibold text-[#48617d] text-sm">
        <Eye className="size-4" />
        {/* 原 hardcoded 文案保留备查：<span>实时预览</span> */}
        <span>{t('workspace.resources.engineerLocalPreview', { defaultValue: '实时预览' })}</span>
      </div>
      <div className="rounded-2xl border border-border bg-background p-4 shadow-sm">
        <div className="flex items-center gap-3">
          {avatarImage?.previewUrl ? (
            <img
              src={avatarImage.previewUrl}
              alt=""
              className="size-[54px] rounded-2xl object-cover"
              draggable={false}
            />
          ) : (
            <span className={cn('grid size-[54px] place-items-center rounded-2xl', fallbackOption.className)}>
              {option ? (
                <Icon className="size-7" strokeWidth={1.8} />
              ) : (
                <span className="text-2xl">{avatar || DEFAULT_ENGINEER_AVATAR}</span>
              )}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              {/* 原 hardcoded 文案保留备查：{name.trim() || '工程师名称'} */}
              <h3 className="truncate font-semibold text-lg">
                {name.trim() || t('workspace.resources.engineerLocalName', { defaultValue: '工程师名称' })}
              </h3>
              {/* 12-31 产品决策：本地工程师暂不展示版本
              <span className="shrink-0 text-muted-foreground text-xs">v{version}</span>
              */}
            </div>
            <p className="mt-3 line-clamp-2 min-h-10 text-muted-foreground text-sm">
              {/* 原 hardcoded 文案保留备查：{description.trim() || '能力简介将显示在这里'} */}
              {description.trim() ||
                t('workspace.resources.engineerLocalDescriptionPlaceholder', { defaultValue: '能力简介将显示在这里' })}
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between border-border border-t pt-4 text-muted-foreground text-xs">
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="size-3.5" />
            {/* 原 hardcoded 文案保留备查：更新于 {date} */}
            {t('workspace.resources.engineerUpdatedAt', { date })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <HardDrive className="size-3.5" />
            {t('workspace.resources.engineerOnlyLocal', { defaultValue: '仅本机可见' })}
          </span>
        </div>
      </div>
      <p className="mt-3 inline-flex items-start gap-1.5 text-muted-foreground text-xs leading-5">
        <HardDrive className="mt-0.5 size-3.5 shrink-0" />
        {/* 原 hardcoded 文案保留备查：仅保存在本地「我的工程师」，不会发布到官方市场 */}
        {t('workspace.resources.engineerLocalPrivateHint', {
          defaultValue: '仅保存在本地「我的工程师」，不会发布到官方市场'
        })}
      </p>
    </aside>
  )
}

function EngineerPromptStep({
  form,
  modelId,
  onGuideQuestionsChange
}: {
  form: UseFormReturn<EngineerLocalFormState>
  modelId?: UniqueModelId
  onGuideQuestionsChange: (questions: string[]) => void
}) {
  const { t } = useTranslation()
  const name = useWatch({ control: form.control, name: 'name' })
  const description = useWatch({ control: form.control, name: 'description' })
  const prompt = useWatch({ control: form.control, name: 'prompt' })
  const [polishing, setPolishing] = useState(false)
  const [polishError, setPolishError] = useState('')
  const polishGeneration = useRef(0)
  useEffect(
    () => () => {
      polishGeneration.current++
    },
    []
  )
  const selectedTemplate = ENGINEER_PROMPT_TEMPLATES.find((template) => template.prompt === prompt)

  const applyTemplate = (template: (typeof ENGINEER_PROMPT_TEMPLATES)[number]) => {
    const hasTemplateName = ENGINEER_PROMPT_TEMPLATES.some((candidate) => candidate.name === name.trim())
    const hasTemplateDescription = ENGINEER_PROMPT_TEMPLATES.some(
      (candidate) => candidate.description === description.trim()
    )
    form.setValue('avatar', template.avatar, { shouldDirty: true })
    form.setValue('avatarImage', null, { shouldDirty: true })
    if (!name.trim() || hasTemplateName) form.setValue('name', template.name, { shouldDirty: true })
    if (!description.trim() || hasTemplateDescription) {
      form.setValue('description', template.description, { shouldDirty: true })
    }
    form.setValue('prompt', template.prompt, { shouldDirty: true })
    onGuideQuestionsChange([...template.guides])
  }

  const polishPrompt = async () => {
    if (!modelId || polishing) return
    const token = ++polishGeneration.current
    setPolishing(true)
    setPolishError('')
    try {
      const result = await ipcApi.request('ai.text.generate', {
        uniqueModelId: modelId,
        utilityTask: true,
        reasoningEffort: 'none',
        system: '润色用户给出的工程师角色提示词，保留原职责与约束，只输出提示词正文，最多1500字。',
        prompt: prompt.trim() || description.trim()
      })
      if (token === polishGeneration.current && form.getValues('prompt') === prompt) {
        const output = result.text.trim().slice(0, 1500)
        if (!output) throw new Error('模型未返回提示词')
        form.setValue('prompt', output, { shouldDirty: true })
      }
    } catch {
      if (token === polishGeneration.current) setPolishError('提示词润色失败，请检查默认模型后重试')
    } finally {
      if (token === polishGeneration.current) setPolishing(false)
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        {/* 原 hardcoded 文案保留备查：<h3>快捷套用行业模板</h3> */}
        <h3 className="font-semibold text-sm text-[#48617d]">
          {t('workspace.resources.engineerLocalTemplateTitle', { defaultValue: '快捷套用行业模板' })}
        </h3>
        <span className="text-muted-foreground text-xs">
          {t('workspace.resources.engineerLocalTemplateHint', { defaultValue: '点选一键填入角色提示词与引导问题' })}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {ENGINEER_PROMPT_TEMPLATES.map((template) => {
          const option = ENGINEER_AVATAR_OPTIONS.find((candidate) => candidate.value === template.avatar)
          const Icon = option?.icon ?? Wrench
          const active = selectedTemplate?.id === template.id
          return (
            <button
              key={template.id}
              type="button"
              aria-pressed={active}
              onClick={() => applyTemplate(template)}
              className={cn(
                'flex min-w-0 items-center gap-2 rounded-xl border bg-background px-3 py-2.5 text-left transition-colors',
                active
                  ? 'border-primary bg-primary/5 ring-1 ring-primary/15'
                  : 'border-border hover:border-primary/50 hover:bg-primary/5'
              )}>
              <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', option?.className)}>
                <Icon className="size-[18px]" strokeWidth={1.8} />
              </span>
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate font-semibold text-sm">{template.label}</span>
                <span className="truncate text-muted-foreground text-xs">{template.sub}</span>
              </span>
              <span
                aria-hidden
                className={cn(
                  'ml-auto size-4 shrink-0 rounded-full border',
                  active ? 'border-foreground bg-foreground' : 'border-muted-foreground/40'
                )}
              />
            </button>
          )
        })}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="engineer-local-prompt" className="font-semibold text-sm text-[#48617d]">
            {t('workspace.resources.engineerRolePrompt', { defaultValue: '角色与身份提示词' })}{' '}
            <span className="text-destructive">*</span>
          </Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!modelId || polishing || (!prompt.trim() && !description.trim())}
            loading={polishing}
            onClick={polishPrompt}
            className="h-8 gap-1.5 rounded-full px-3 text-xs">
            <Sparkles className="size-3.5" />
            {/* 原 hardcoded 文案保留备查：提示词润色 */}
            {t('workspace.resources.engineerLocalPolish', { defaultValue: '提示词润色' })}
          </Button>
        </div>
        {polishError ? (
          <p role="alert" className="text-destructive text-xs">
            {polishError}
          </p>
        ) : null}
        <Textarea.Input
          id="engineer-local-prompt"
          value={prompt}
          maxLength={1500}
          rows={10}
          // 原 hardcoded 文案保留备查：placeholder="定义该工程师的身份定位、专业分析方法、术语口径与输出约束"
          placeholder={t('workspace.resources.engineerLocalPromptPlaceholder', {
            defaultValue: '定义该工程师的身份定位、专业分析方法、术语口径与输出约束'
          })}
          onValueChange={(value) => form.setValue('prompt', value, { shouldDirty: true })}
          className="min-h-[250px] rounded-xl px-3 py-3 text-sm leading-6"
        />
        <div className="flex items-center justify-between gap-3 text-muted-foreground text-xs">
          {/* 原 hardcoded 文案保留备查：<span>将作为该本地工程师的系统角色指令生效；「提示词润色」默认调用平台默认模型。</span> */}
          <span>
            {t('workspace.resources.engineerLocalPromptHint', {
              defaultValue: '将作为该本地工程师的系统角色指令生效；「提示词润色」默认调用平台默认模型。'
            })}
          </span>
          <span className="shrink-0 tabular-nums">{prompt.length} / 1500</span>
        </div>
      </div>
    </section>
  )
}

function GuideQuestionFields({
  values,
  disabled,
  onChange,
  onAdd,
  onRemove
}: {
  values: string[]
  disabled: boolean
  onChange: (index: number, value: string) => void
  onAdd: () => void
  onRemove: (index: number) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        {/* 原 hardcoded 文案保留备查：<div>填写 1~3 条问题，每条最多 30 个字且不能重复。</div> */}
        <div className="text-muted-foreground text-xs">
          {t('workspace.resources.engineerLocalGuideHint', {
            max: GUIDE_QUESTION_SLOTS,
            length: GUIDE_QUESTION_MAX,
            defaultValue: '填写 1~{{max}} 条问题，每条最多 {{length}} 个字且不能重复。'
          })}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled || values.length >= GUIDE_QUESTION_SLOTS}
          onClick={onAdd}
          className="shrink-0 text-primary">
          {/* 原 hardcoded 文案保留备查：添加引导问题（{values.length}/{GUIDE_QUESTION_SLOTS}） */}
          {t('workspace.resources.engineerLocalGuideAdd', {
            count: values.length,
            total: GUIDE_QUESTION_SLOTS,
            defaultValue: '添加引导问题（{{count}}/{{total}}）'
          })}
        </Button>
      </div>
      {values.length === 0 ? (
        // 原 hardcoded 文案保留备查：<p>暂无引导问题</p>
        <p className="rounded-xl border border-dashed p-5 text-center text-muted-foreground text-sm">
          {t('workspace.resources.engineerLocalGuideEmpty', { defaultValue: '暂无引导问题' })}
        </p>
      ) : null}
      {values.map((value, index) => (
        <div key={index} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            {/* 原 hardcoded 文案保留备查：<Label>引导问题 {index + 1}</Label> */}
            <Label htmlFor={`engineer-guide-question-${index}`}>
              {t('workspace.resources.engineerLocalGuideIndex', {
                index: index + 1,
                defaultValue: '引导问题 {{index}}'
              })}
            </Label>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">
                {value.length}/{GUIDE_QUESTION_MAX}
              </span>
              {values.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={() => onRemove(index)}
                  className="h-6 px-1.5 text-muted-foreground">
                  {/* 原 hardcoded 文案保留备查：移除 */}
                  {t('workspace.resources.engineerLocalGuideRemove', { defaultValue: '移除' })}
                </Button>
              ) : null}
            </div>
          </div>
          <Input
            id={`engineer-guide-question-${index}`}
            value={value}
            maxLength={GUIDE_QUESTION_MAX}
            disabled={disabled}
            // 原 hardcoded 文案保留备查：placeholder="例如：检查这张图纸的关键尺寸"
            placeholder={t('workspace.resources.engineerLocalGuideExample', {
              defaultValue: '例如：检查这张图纸的关键尺寸'
            })}
            onChange={(event) => onChange(index, event.target.value)}
          />
        </div>
      ))}
    </div>
  )
}

function EngineerResourcePicker({
  kind,
  skills,
  loading,
  mcpServers,
  mcpStatuses,
  selectedIds,
  onSelect,
  disabled
}: {
  kind: 'skill' | 'connector'
  skills: InstalledSkill[]
  loading: boolean
  mcpServers: McpServer[]
  mcpStatuses: Record<string, { state: McpRuntimeStatusState; authorizing?: boolean }>
  selectedIds: readonly string[]
  onSelect: (id: string) => void
  disabled: boolean
}) {
  const [query, setQuery] = useState('')
  const selected = new Set(selectedIds)
  const keyword = query.trim().toLowerCase()
  const { i18n, t } = useTranslation()
  const skillDisplayName = (skill: InstalledSkill) => getSkillDisplayName(skill, i18n.resolvedLanguage ?? i18n.language)
  const availableSkills = skills.filter(
    (skill) => skill.isGlobalEnabled && !isRuntimeBuiltinSkill(skill) && !selected.has(skill.id)
  )
  const availableConnectors = mcpServers
    .filter((server) => !isBrowserMcpServer(server))
    .filter((server) => !selected.has(server.id))
  const rows = kind === 'skill' ? availableSkills : availableConnectors
  const filteredRows = rows.filter((resource) => {
    const searchable =
      kind === 'skill'
        ? [
            skillDisplayName(resource as InstalledSkill),
            resource.name,
            resource.description ?? '',
            ...(resource as InstalledSkill).sourceTags
          ].join(' ')
        : [
            resource.name,
            resource.description ?? '',
            (resource as McpServer).searchKey ?? '',
            ...((resource as McpServer).tags ?? []),
            getMcpRuntimeStatusLabel(
              resource as McpServer,
              mcpStatuses[resource.id]?.state ?? ((resource as McpServer).isActive ? 'unknown' : 'disabled')
            )
          ].join(' ')
    return !keyword || searchable.toLowerCase().includes(keyword)
  })

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <InputGroup className="h-8 min-w-0 bg-muted/30">
        <InputGroupAddon>
          <Search className="size-3.5" />
        </InputGroupAddon>
        <InputGroupInput
          value={query}
          // 原 hardcoded 文案保留备查：placeholder={kind === 'skill' ? '搜索技能名称、标签或用途…' : '搜索合规连接器名称或工具…'}
          placeholder={
            kind === 'skill'
              ? t('workspace.resources.engineerLocalSearchSkill', { defaultValue: '搜索技能名称、标签或用途…' })
              : t('workspace.resources.engineerLocalSearchConnector', { defaultValue: '搜索合规连接器名称或工具…' })
          }
          aria-label={
            kind === 'skill'
              ? t('workspace.resources.engineerLocalSearchSkillLabel', { defaultValue: '搜索技能名称、标签或用途' })
              : t('workspace.resources.engineerLocalSearchConnectorLabel', { defaultValue: '搜索合规连接器名称或工具' })
          }
          onChange={(event) => setQuery(event.target.value)}
        />
      </InputGroup>
      <div className="flex max-h-[210px] min-w-0 flex-col gap-0.5 overflow-y-auto overscroll-contain">
        {loading ? (
          // 原 hardcoded 文案保留备查：<div>加载中…</div>
          <div className="py-4 text-center text-muted-foreground text-xs">{t('common.loading')}</div>
        ) : filteredRows.length ? (
          filteredRows.map((resource) => {
            const isSkill = kind === 'skill'
            const skill = isSkill ? (resource as InstalledSkill) : undefined
            const server = isSkill ? undefined : (resource as McpServer)
            const runtimeState = server
              ? (mcpStatuses[server.id]?.state ?? (server.isActive ? 'unknown' : 'disabled'))
              : undefined
            const subtitle = skill
              ? // 原 hardcoded 文案保留备查：`${skill.isGlobalEnabled ? '已开启' : '已关闭'} · ${skill.sourceTags[0] ?? skill.description ?? '暂无用途说明'}`
                `${
                  skill.isGlobalEnabled
                    ? t('workspace.resources.engineerLocalStateOn', { defaultValue: '已开启' })
                    : t('workspace.resources.engineerLocalStateOff', { defaultValue: '已关闭' })
                } · ${
                  skill.sourceTags[0] ??
                  skill.description ??
                  t('workspace.resources.engineerLocalNoUsageHint', { defaultValue: '暂无用途说明' })
                }`
              : undefined

            return (
              <button
                key={resource.id}
                type="button"
                disabled={disabled || (!isSkill && !server?.isActive)}
                onClick={() => onSelect(resource.id)}
                className="flex w-full min-w-0 items-center justify-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-50">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  {isSkill ? (
                    <Zap className="size-3.5" strokeWidth={1.6} />
                  ) : server?.logoUrl ? (
                    <img src={server.logoUrl} alt="" className="size-full rounded-lg object-contain" />
                  ) : (
                    <Wrench className="size-3.5" strokeWidth={1.6} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5 text-foreground text-[13px] font-medium">
                    <span className="truncate" title={isSkill ? skillDisplayName(skill!) : resource.name}>
                      {isSkill ? skillDisplayName(skill!) : resource.name}
                    </span>
                    {skill?.source === 'builtin' ? (
                      <Badge
                        variant="secondary"
                        className="shrink-0 border-0 bg-secondary px-1.5 py-px font-normal text-muted-foreground text-[11px]">
                        {/* 原 hardcoded 文案保留备查：默认启用 */}
                        {t('workspace.resources.engineerLocalBuiltinSkill', { defaultValue: '默认启用' })}
                      </Badge>
                    ) : null}
                    {isSkill ? (
                      <span className="ml-auto shrink-0 text-muted-foreground text-[11px]">
                        {/* 原 hardcoded 文案保留备查：{skill?.version ? `v${skill.version}` : '版本未提供'} */}
                        {skill?.version
                          ? `v${skill.version}`
                          : t('workspace.resources.engineerLocalVersionMissing', { defaultValue: '版本未提供' })}
                      </span>
                    ) : null}
                  </span>
                  {skill ? (
                    <span className="mt-0.5 block truncate text-muted-foreground text-[11.5px]" title={subtitle}>
                      {subtitle}
                    </span>
                  ) : (
                    <span className="mt-0.5 block truncate text-muted-foreground text-[11.5px]">
                      {getMcpRuntimeStatusLabel(server!, runtimeState!)} ·{' '}
                      {getMcpAuthorizationLabel(server!, runtimeState!, mcpStatuses[server!.id]?.authorizing)}
                    </span>
                  )}
                </span>
              </button>
            )
          })
        ) : (
          <div className="px-2 py-4 text-center text-muted-foreground text-xs">
            {/* 原 hardcoded 文案保留备查：{keyword ? '未找到匹配的资源' : `暂无可添加的${kind === 'skill' ? '技能' : '连接器'}`} */}
            {keyword
              ? t('workspace.resources.engineerLocalNoMatch', { defaultValue: '未找到匹配的资源' })
              : t('workspace.resources.engineerLocalNothingToAdd', {
                  kind:
                    kind === 'skill'
                      ? t('workspace.resources.engineerLocalSkillNoun', { defaultValue: '技能' })
                      : t('workspace.resources.engineerLocalConnectorNoun', { defaultValue: '连接器' }),
                  defaultValue: '暂无可添加的{{kind}}'
                })}
          </div>
        )}
      </div>
    </div>
  )
}

function EngineerResourcesStep({
  skills,
  skillsLoading,
  selectedSkillIds,
  selectedMcpServerIds,
  onSkillIdsChange,
  onMcpServerIdsChange,
  disabled
}: {
  skills: InstalledSkill[]
  skillsLoading: boolean
  selectedSkillIds: string[]
  selectedMcpServerIds: string[]
  onSkillIdsChange: (ids: string[]) => void
  onMcpServerIdsChange: (ids: string[]) => void
  disabled: boolean
}) {
  const [openPicker, setOpenPicker] = useState<'skill' | 'connector' | null>(null)
  const { i18n, t } = useTranslation()
  const { mcpServers, isLoading: mcpLoading } = useMcpServers(undefined, { enabled: true })
  const mcpStatuses = useMcpRuntimeStatusMap(mcpServers)

  const skillNames = new Map(
    skills.map((skill) => [skill.id, getSkillDisplayName(skill, i18n.resolvedLanguage ?? i18n.language)])
  )
  const connectorDetails = new Map(mcpServers.map((server) => [server.id, server]))
  const skillNoun = t('workspace.resources.engineerLocalSkillNoun', { defaultValue: '技能' })
  const connectorNoun = t('workspace.resources.engineerLocalConnectorNoun', { defaultValue: '连接器' })
  const stateOn = t('workspace.resources.engineerLocalStateOn', { defaultValue: '已开启' })
  const stateOff = t('workspace.resources.engineerLocalStateOff', { defaultValue: '已关闭' })
  const versionMissing = t('workspace.resources.engineerLocalVersionMissing', { defaultValue: '版本未提供' })
  const resourceUnavailable = t('workspace.resources.engineerLocalResourceUnavailable', {
    defaultValue: '资源不可用'
  })
  // 原 hardcoded 文案保留备查：boundResources 内的 '版本未提供' / '已开启' / '已关闭' / '资源不可用'
  const boundResources = [
    ...selectedSkillIds.map((id) => {
      const skill = skills.find((item) => item.id === id)
      return {
        id,
        kind: 'skill' as const,
        name: skillNames.get(id) ?? id,
        version: skill?.version ? `v${skill.version}` : versionMissing,
        state: skill?.isGlobalEnabled ? stateOn : stateOff
      }
    }),
    ...selectedMcpServerIds.map((id) => {
      const server = connectorDetails.get(id)
      const status = server ? mcpStatuses[id] : undefined
      const runtimeState: McpRuntimeStatusState = server
        ? (status?.state ?? (server.isActive ? 'unknown' : 'disabled'))
        : 'unknown'
      return {
        id,
        kind: 'connector' as const,
        name: server?.name ?? id,
        state: server ? getMcpConnectorStatusLabel(server, runtimeState, status?.authorizing) : resourceUnavailable
      }
    })
  ]

  const removeResource = (kind: 'skill' | 'connector', id: string) => {
    if (kind === 'skill') onSkillIdsChange(selectedSkillIds.filter((currentId) => currentId !== id))
    else onMcpServerIdsChange(selectedMcpServerIds.filter((currentId) => currentId !== id))
  }

  const changeSkills = (ids: string[]) => {
    onSkillIdsChange(ids)
    setOpenPicker(null)
  }

  const changeConnectors = (ids: string[]) => {
    onMcpServerIdsChange(ids)
    setOpenPicker(null)
  }

  return (
    <div className={cn('space-y-5', openPicker && 'pb-56')}>
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          {/* 原 hardcoded 文案保留备查：<h3>已绑定技能与连接器</h3> */}
          <h3 className="font-semibold text-base">
            {t('workspace.resources.engineerLocalBoundTitle', { defaultValue: '已绑定技能与连接器' })}
          </h3>
          {/* 原 hardcoded 文案保留备查：技能 {selectedSkillIds.length} · 连接器 {selectedMcpServerIds.length} */}
          <span className="text-muted-foreground text-xs">
            {t('workspace.resources.engineerLocalBoundSummary', {
              skillCount: selectedSkillIds.length,
              connectorCount: selectedMcpServerIds.length,
              defaultValue: '技能 {{skillCount}} · 连接器 {{connectorCount}}'
            })}
          </span>
        </div>
        {boundResources.length ? (
          <div className="space-y-1.5">
            {boundResources.map((resource) => (
              <div
                key={`${resource.kind}:${resource.id}`}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-border-subtle px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm" title={resource.name}>
                    {resource.name}
                  </div>
                  <div className="flex flex-wrap gap-x-2 text-muted-foreground text-[11px]">
                    {/* 原 hardcoded 文案保留备查：<span>{resource.kind === 'skill' ? '技能' : '连接器'}</span> */}
                    <span>{resource.kind === 'skill' ? skillNoun : connectorNoun}</span>
                    {'version' in resource ? <span>{resource.version}</span> : null}
                    <span>{resource.state}</span>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  // 原 hardcoded 文案保留备查：aria-label={`移除${resource.kind === 'skill' ? '技能' : '连接器'} ${resource.name}`}
                  aria-label={t('workspace.resources.engineerLocalRemoveResource', {
                    kind: resource.kind === 'skill' ? skillNoun : connectorNoun,
                    name: resource.name,
                    defaultValue: '移除{{kind}} {{name}}'
                  })}
                  disabled={disabled}
                  onClick={() => removeResource(resource.kind, resource.id)}
                  className="size-6 shrink-0 text-muted-foreground hover:text-foreground">
                  <X className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          // 原 hardcoded 文案保留备查：<p>暂未绑定技能或连接器。个人本地工程师可直接凭提示词运行，也可按需在下方添加。</p>
          <p className="text-muted-foreground text-sm">
            {t('workspace.resources.engineerLocalBoundEmpty', {
              defaultValue: '暂未绑定技能或连接器。个人本地工程师可直接凭提示词运行，也可按需在下方添加。'
            })}
          </p>
        )}
      </section>

      <section className="space-y-3">
        {/* 原 hardcoded 文案保留备查：<h3>添加技能与连接器</h3> */}
        <h3 className="font-semibold text-base">
          {t('workspace.resources.engineerLocalAddTitle', { defaultValue: '添加技能与连接器' })}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="relative min-w-0">
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => setOpenPicker((current) => (current === 'skill' ? null : 'skill'))}
              className={cn(
                'h-9 w-full justify-between rounded-lg bg-muted/20 px-3 font-normal text-[13px] text-muted-foreground',
                openPicker === 'skill' && 'border-emerald-500 bg-background ring-2 ring-emerald-500/15'
              )}>
              <span>
                {/* 原 hardcoded 文案保留备查：<span>选择技能</span> */}
                {t('workspace.resources.engineerLocalSelectSkill', { defaultValue: '选择技能' })}
              </span>
              <ChevronDown className={cn('size-4 transition-transform', openPicker === 'skill' && 'rotate-180')} />
            </Button>
            {openPicker === 'skill' ? (
              <div className="absolute top-[calc(100%+5px)] right-0 left-0 z-30 rounded-[11px] border border-border-subtle bg-background p-2 shadow-[0_10px_30px_rgba(21,43,68,0.12)]">
                <EngineerResourcePicker
                  kind="skill"
                  skills={skills}
                  loading={skillsLoading}
                  mcpServers={mcpServers}
                  mcpStatuses={mcpStatuses}
                  selectedIds={selectedSkillIds}
                  onSelect={(id) => changeSkills([...selectedSkillIds, id])}
                  disabled={disabled}
                />
              </div>
            ) : null}
          </div>
          <div className="relative min-w-0">
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => setOpenPicker((current) => (current === 'connector' ? null : 'connector'))}
              className={cn(
                'h-9 w-full justify-between rounded-lg bg-muted/20 px-3 font-normal text-[13px] text-muted-foreground',
                openPicker === 'connector' && 'border-emerald-500 bg-background ring-2 ring-emerald-500/15'
              )}>
              {/* 原 hardcoded 文案保留备查：<span>选择连接器（可选，允许只读/产物生成）</span> */}
              <span>
                {t('workspace.resources.engineerLocalSelectConnector', {
                  defaultValue: '选择连接器（可选，允许只读/产物生成）'
                })}
              </span>
              <ChevronDown
                className={cn('size-4 shrink-0 transition-transform', openPicker === 'connector' && 'rotate-180')}
              />
            </Button>
            {openPicker === 'connector' ? (
              <div className="absolute top-[calc(100%+5px)] right-0 left-0 z-30 rounded-[11px] border border-border-subtle bg-background p-2 shadow-[0_10px_30px_rgba(21,43,68,0.12)]">
                <EngineerResourcePicker
                  kind="connector"
                  skills={skills}
                  loading={mcpLoading}
                  mcpServers={mcpServers}
                  mcpStatuses={mcpStatuses}
                  selectedIds={selectedMcpServerIds}
                  onSelect={(id) => changeConnectors([...selectedMcpServerIds, id])}
                  disabled={disabled}
                />
              </div>
            ) : null}
          </div>
        </div>
        {/* 原 hardcoded 文案保留备查：<p>个人自建工程师默认无需绑定 MCP；如需外部查询或产物生成，可在此按需选择合规连接器。</p> */}
        <p className="text-muted-foreground text-sm">
          {t('workspace.resources.engineerLocalResourcesHint', {
            defaultValue: '个人自建工程师默认无需绑定 MCP；如需外部查询或产物生成，可在此按需选择合规连接器。'
          })}
        </p>
      </section>
    </div>
  )
}

export function EngineerLocalFormDialog({
  open,
  mode = 'create',
  initialValues,
  isSubmitting = false,
  onOpenChange,
  onSubmit
}: EngineerLocalFormDialogProps) {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState('basic')
  const initialSkillIdsRef = useRef<string[]>(initialValues?.skillIds ?? [])
  const [guideQuestions, setGuideQuestions] = useState<string[]>(() =>
    (initialValues?.guideQuestions ?? []).slice(0, GUIDE_QUESTION_SLOTS)
  )
  const form = useForm<EngineerLocalFormState>({ defaultValues: defaultFormValues(initialValues) })
  const { defaultModel } = useDefaultModel({ enabled: open })
  const { skills, loading: skillsLoading } = useInstalledSkills(undefined, { enabled: open })
  useReconcileSkillsOnOpen(open)
  const submitPendingRef = useRef(false)
  const lastResetKeyRef = useRef<string | null>(null)
  const initialValuesKey = JSON.stringify({
    avatar: initialValues?.avatar,
    name: initialValues?.name,
    description: initialValues?.description,
    prompt: initialValues?.prompt,
    guideQuestions: initialValues?.guideQuestions,
    skillIds: initialValues?.skillIds,
    mcpServerIds: initialValues?.mcpServerIds,
    modelId: initialValues?.modelId,
    agentType: initialValues?.agentType,
    permissionMode: initialValues?.permissionMode,
    avatarImageUrl: initialValues?.avatarImageUrl,
    version: initialValues?.version,
    updatedAt: initialValues?.updatedAt
  })

  useEffect(() => {
    if (!open) {
      lastResetKeyRef.current = null
      return
    }
    const resetKey = `${mode}:${initialValuesKey}`
    if (lastResetKeyRef.current === resetKey) return
    lastResetKeyRef.current = resetKey
    form.reset(defaultFormValues(initialValues))
    initialSkillIdsRef.current = initialValues?.skillIds ?? []
    setGuideQuestions((initialValues?.guideQuestions ?? []).slice(0, GUIDE_QUESTION_SLOTS))
    setActiveTab('basic')
  }, [form, initialValues, initialValuesKey, mode, open])

  useEffect(() => {
    if (!open || form.getValues('modelId') || !defaultModel?.id) return
    form.setValue('modelId', defaultModel.id, { shouldDirty: false })
  }, [defaultModel?.id, form, open])

  const submitting = isSubmitting || form.formState.isSubmitting
  const updateQuestion = (index: number, value: string) => {
    setGuideQuestions((current) => {
      const next = [...current]
      next[index] = value
      return next
    })
  }

  const addQuestion = () => {
    setGuideQuestions((current) => (current.length >= GUIDE_QUESTION_SLOTS ? current : [...current, '']))
  }

  const removeQuestion = (index: number) => {
    setGuideQuestions((current) => current.filter((_, currentIndex) => currentIndex !== index))
  }

  const fillExample = () => {
    form.setValue('avatar', '🧪', { shouldDirty: true })
    form.setValue('avatarImage', null, { shouldDirty: true })
    form.setValue('name', '我的来料质检工程师', { shouldDirty: true })
    form.setValue('description', '从供应商检验记录表中识别超差样件，标注行号与待复测清单。', { shouldDirty: true })
    form.setValue(
      'prompt',
      '你是资深来料质量检验工程师，负责核对供应商批次检验表与工程图公差要求。请严格依据原表判定并列出超差样件与行号，不臆测未测根因，缺失信息标注待复测。',
      { shouldDirty: true }
    )
    setGuideQuestions(['整理本批来料检验表中的超差样件与行号', '按供应商统计近三批不合格项目分布'])
    setActiveTab('basic')
  }

  const submit = form.handleSubmit(async (values) => {
    if (!values.name.trim()) {
      setActiveTab('basic')
      // 原 hardcoded 文案保留备查：toast.error('请输入工程师名称')
      toast.error(t('workspace.resources.engineerLocalNameRequired', { defaultValue: '请输入工程师名称' }))
      return
    }
    if (!values.description.trim()) {
      setActiveTab('basic')
      // 原 hardcoded 文案保留备查：toast.error('请输入能力简介')
      toast.error(t('workspace.resources.engineerLocalDescriptionRequired', { defaultValue: '请输入能力简介' }))
      return
    }
    if (!values.prompt.trim()) {
      setActiveTab('prompt')
      // 原 hardcoded 文案保留备查：toast.error('请输入提示词')
      toast.error(t('workspace.resources.engineerLocalPromptRequired', { defaultValue: '请输入提示词' }))
      return
    }
    // 传入 t 以便校验失败提示随界面语言切换；不传时保留原中文文案（纯函数单测依赖）
    const questionError = validateEngineerGuideQuestions(guideQuestions, t)
    if (questionError) {
      setActiveTab('guide')
      toast.error(questionError)
      return
    }
    if (!values.modelId) {
      // 原 hardcoded 文案保留备查：toast.error('当前没有可用的默认模型，请先配置模型')
      toast.error(
        t('workspace.resources.engineerLocalNoDefaultModel', {
          defaultValue: '当前没有可用的默认模型，请先配置模型'
        })
      )
      return
    }
    if (submitPendingRef.current) return
    submitPendingRef.current = true
    try {
      await onSubmit({
        avatar: values.avatar,
        avatarImage: values.avatarImage?.data ?? null,
        name: values.name.trim(),
        description: values.description.trim(),
        prompt: values.prompt.trim(),
        guideQuestions: normalizeEngineerGuideQuestions(guideQuestions),
        skillIds: values.skillIds,
        mcpServerIds: values.mcpServerIds,
        modelId: values.modelId,
        agentType: values.agentType,
        permissionMode: values.permissionMode,
        skillUpdates: Array.from(new Set([...initialSkillIdsRef.current, ...values.skillIds])).map((skillId) => ({
          skillId,
          isEnabled: values.skillIds.includes(skillId)
        }))
      })
    } finally {
      submitPendingRef.current = false
    }
  })

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !submitting && onOpenChange(nextOpen)}>
      <DialogContent className="flex h-[min(820px,92vh)] w-[calc(100vw-2rem)] !max-w-[840px] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-border-subtle border-b px-6 py-4">
          <DialogTitle className="text-lg">
            {/* 原 hardcoded 文案保留备查：{mode === 'create' ? '新建工程师（本地）' : '编辑工程师（本地）'} */}
            {mode === 'create'
              ? t('workspace.resources.engineerLocalCreateTitle', { defaultValue: '新建工程师（本地）' })
              : t('workspace.resources.engineerLocalEditTitle', { defaultValue: '编辑工程师（本地）' })}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="flex min-h-0 flex-1 flex-col">
              <TabsList className="mx-6 mt-2 inline-grid w-fit grid-cols-4 justify-start gap-3 rounded-none border-b border-transparent bg-transparent p-0">
                <TabsTrigger
                  value="basic"
                  className="relative h-10 rounded-none bg-transparent px-1 text-sm text-muted-foreground shadow-none after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:bg-foreground after:opacity-0 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:opacity-100">
                  {/* 原 hardcoded 文案保留备查：基本信息 */}
                  {t('workspace.resources.engineerLocalTabBasic', { defaultValue: '基本信息' })}
                </TabsTrigger>
                <TabsTrigger
                  value="prompt"
                  className="relative h-10 rounded-none bg-transparent px-1 text-sm text-muted-foreground shadow-none after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:bg-foreground after:opacity-0 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:opacity-100">
                  {/* 原 hardcoded 文案保留备查：提示词 */}
                  {t('workspace.resources.engineerLocalTabPrompt', { defaultValue: '提示词' })}
                </TabsTrigger>
                <TabsTrigger
                  value="guide"
                  className="relative h-10 rounded-none bg-transparent px-1 text-sm text-muted-foreground shadow-none after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:bg-foreground after:opacity-0 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:opacity-100">
                  <span>{t('workspace.resources.engineerGuideQuestions')}</span>
                  <Badge
                    variant="secondary"
                    className="ml-1 rounded-md bg-warning-subtle px-1.5 py-0.5 text-warning-subtle-foreground">
                    {normalizeEngineerGuideQuestions(guideQuestions).length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger
                  value="resources"
                  className="relative h-10 rounded-none bg-transparent px-1 text-sm text-muted-foreground shadow-none after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:bg-foreground after:opacity-0 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:opacity-100">
                  {/* 原 hardcoded 文案保留备查：技能与连接器 */}
                  {t('workspace.resources.engineerLocalTabResources', { defaultValue: '技能与连接器' })}
                </TabsTrigger>
              </TabsList>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <TabsContent
                  value="basic"
                  className="mt-0 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.82fr)]">
                  <section className="min-w-0 space-y-5">
                    <div className="flex items-center gap-3">
                      {/* 原 hardcoded 文案保留备查：<Label>工程师头像</Label> */}
                      <Label className="font-semibold text-sm text-[#48617d]">
                        {t('workspace.resources.engineerLocalAvatarLabel', { defaultValue: '工程师头像' })}
                      </Label>
                      {mode === 'create' ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={submitting}
                          onClick={fillExample}
                          className="ml-auto gap-1.5 text-sm hover:bg-transparent hover:text-foreground">
                          <Sparkles className="size-4" />
                          {/* 原 hardcoded 文案保留备查：填入完整示例 */}
                          {t('workspace.resources.engineerLocalFillExample', { defaultValue: '填入完整示例' })}
                        </Button>
                      ) : null}
                    </div>
                    <EngineerAvatarField form={form} disabled={submitting} />
                    <div className="space-y-1.5">
                      <Label htmlFor="engineer-local-name" className="font-semibold text-sm text-[#48617d]">
                        {/* 原 hardcoded 文案保留备查：工程师名称 <span className="text-destructive">*</span> */}
                        {t('workspace.resources.engineerLocalName', { defaultValue: '工程师名称' })}{' '}
                        <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="engineer-local-name"
                        value={useWatch({ control: form.control, name: 'name' })}
                        maxLength={ENGINEER_NAME_MAX}
                        disabled={submitting}
                        // 原 hardcoded 文案保留备查：placeholder="例如，我的来料质检工程师"
                        placeholder={t('workspace.resources.engineerLocalNamePlaceholder', {
                          defaultValue: '例如，我的来料质检工程师'
                        })}
                        onChange={(event) => form.setValue('name', event.target.value, { shouldDirty: true })}
                        className="h-10 rounded-lg px-3 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="engineer-local-description" className="font-semibold text-sm text-[#48617d]">
                        {/* 原 hardcoded 文案保留备查：能力简介 <span className="text-destructive">*</span> */}
                        {t('workspace.resources.engineerLocalDescription', { defaultValue: '能力简介' })}{' '}
                        <span className="text-destructive">*</span>
                      </Label>
                      <Textarea.Input
                        id="engineer-local-description"
                        value={useWatch({ control: form.control, name: 'description' })}
                        maxLength={ENGINEER_DESCRIPTION_MAX}
                        rows={4}
                        disabled={submitting}
                        // 原 hardcoded 文案保留备查：placeholder="一句话说明适用场景和能交付的结果"
                        placeholder={t('workspace.resources.engineerLocalDescriptionInputPlaceholder', {
                          defaultValue: '一句话说明适用场景和能交付的结果'
                        })}
                        onValueChange={(value) => form.setValue('description', value, { shouldDirty: true })}
                        className="rounded-lg px-3 py-3 text-sm"
                      />
                    </div>
                  </section>
                  <EngineerLivePreview
                    form={form}
                    version={initialValues?.version ?? '1.0.0'}
                    updatedAt={initialValues?.updatedAt}
                  />
                </TabsContent>
                <TabsContent value="prompt" className="mt-0 min-h-[360px]">
                  <EngineerPromptStep
                    form={form}
                    modelId={defaultModel?.id}
                    onGuideQuestionsChange={setGuideQuestions}
                  />
                </TabsContent>
                <TabsContent value="guide" className="mt-0">
                  <GuideQuestionFields
                    values={guideQuestions}
                    disabled={submitting}
                    onChange={updateQuestion}
                    onAdd={addQuestion}
                    onRemove={removeQuestion}
                  />
                </TabsContent>
                <TabsContent value="resources" className="mt-0">
                  <EngineerResourcesStep
                    skills={skills}
                    skillsLoading={skillsLoading}
                    selectedSkillIds={useWatch({ control: form.control, name: 'skillIds' })}
                    selectedMcpServerIds={useWatch({ control: form.control, name: 'mcpServerIds' })}
                    onSkillIdsChange={(ids) => form.setValue('skillIds', ids, { shouldDirty: true })}
                    onMcpServerIdsChange={(ids) => form.setValue('mcpServerIds', ids, { shouldDirty: true })}
                    disabled={submitting}
                  />
                </TabsContent>
              </div>
            </Tabs>
            <DialogFooter className="border-border-subtle border-t px-6 py-3">
              <Button type="button" variant="ghost" disabled={submitting} onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={submitting} disabled={submitting}>
                {/* 原 hardcoded 文案保留备查：保存到本地 */}
                {t('workspace.resources.engineerLocalSaveToLocal', { defaultValue: '保存到本地' })}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
