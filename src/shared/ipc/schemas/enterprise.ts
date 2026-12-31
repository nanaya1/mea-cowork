import * as z from 'zod'

import {
  EngineerDetailSchema,
  EngineerPreflightResultSchema,
  EngineerListResponseSchema,
  EngineerRecruitResultSchema,
  EngineerVersionCheckResponseSchema
} from '@shared/data/types/officialEngineer'

import { defineRoute } from '../define'

// [enterprise] T0 企业扩展 IPC 契约。

export const enterpriseStatusSchema = z.strictObject({
  phase: z.enum(['signed-out', 'authorizing', 'signed-in']),
  // [enterprise] authMode 仅支持管理端 PKCE OAuth。
  // authMode: z.enum(['management-oauth', 'management-exchange', 'official-direct']) // [enterprise] 旧多模式 schema 已删除
  authMode: z.literal('management-oauth'),
  displayName: z.string().nullable(),
  phone: z.string().nullable(),
  role: z.string().nullable(),
  loginAttemptId: z.string().nullable().optional(),
  loginStartedAt: z.number().nullable().optional(),
  loginError: z.enum(['timeout', 'failed', 'denied']).nullable().optional()
})

export type EnterpriseStatus = z.infer<typeof enterpriseStatusSchema>

// [enterprise] 分类/标签 facet：只透传展示所需字段，忽略服务端其余字段（id/sort_order/enabled 等）
// 注意：IpcRouter 只运行时校验 input，output 是编译期契约；字符串→facet 的归一化在 OrgSkillCatalog 完成
const orgSkillFacetSchema = z.strictObject({
  code: z.string(),
  name: z.string()
})

const orgSkillItemSchema = z.strictObject({
  installedVersion: z.string().optional(),
  resourceId: z.string().optional(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  version: z.string(),
  contentHash: z.string(),
  downloadUrl: z.string(),
  iconUrl: z.string().nullable().optional(),
  author: z.string().nullish(),
  updateTime: z.string().nullish(),
  downloadCount: z.number().int().nonnegative().nullish(),
  categories: z.array(orgSkillFacetSchema).optional(),
  tags: z.array(orgSkillFacetSchema).optional()
})

const orgConnectorItemSchema = z.strictObject({
  resourceId: z.string().optional(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  // 目录 v2 与管理台快速创建对齐：stdio/sse/streamableHttp（旧服务端恒为 sse）
  type: z.enum(['stdio', 'sse', 'streamableHttp']),
  baseUrl: z.string(),
  config: z.record(z.string(), z.unknown()),
  iconUrl: z.string().nullable().optional(),
  sourceReference: z.string().optional(),
  installed: z.boolean().optional()
})

/**
 * 个人资源服务端详情。详情接口返回的是服务端资源模型，渲染层会根据
 * 官方工程师快照或本地资源状态补充运行时状态，不把这些字段当成本地安装记录。
 */
const personalSkillDetailSchema = z.strictObject({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  name: z.string(),
  displayName: z.string().nullish(),
  description: z.string().nullish(),
  iconFileCode: z.string().nullish(),
  status: z.string(),
  enabled: z.number().int(),
  version: z.string().min(1),
  contentHash: z.string(),
  packageFileCode: z.string(),
  author: z.string().nullish(),
  updateTime: z.string().nullish(),
  downloadCount: z.number().int().nonnegative().nullish(),
  categories: z.array(orgSkillFacetSchema).nullish(),
  tagItems: z.array(orgSkillFacetSchema).nullish()
})

const personalConnectorDetailSchema = z.strictObject({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  name: z.string(),
  displayName: z.string().nullish(),
  description: z.string().nullish(),
  iconFileCode: z.string().nullish(),
  status: z.string(),
  enabled: z.number().int(),
  // 连接器详情接口当前不一定返回版本，官方工程师快照中的版本仍作为展示基准。
  version: z.string().min(1).nullish(),
  transportType: z.string(),
  baseUrl: z.string().nullish(),
  configJson: z.string().nullish()
})

const engineerProfileSchema = z.strictObject({
  agentId: z.string(),
  officialId: z.number().int().positive(),
  source: z.literal('official').optional(),
  currentVersion: z.string(),
  currentContentHash: z.string(),
  currentSnapshotId: z.string(),
  isEnabled: z.boolean(),
  lastCheckedAt: z.number().int().positive().optional(),
  latestVersion: z.string().optional(),
  updateAvailable: z.boolean().optional(),
  marketStatus: z.enum(['published', 'unavailable']).optional(),
  removed: z.boolean().optional()
})

// MEA:toolbox-product-cards 与 Java 接口使用同一编码规则，按原大小写请求和匹配。
export const toolboxCode = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{1,49}$/)
export const toolboxMode = z.enum(['EMBEDDED', 'BROWSER'])
export const toolboxItem = z.object({
  code: toolboxCode,
  name: z.string().trim().min(1),
  tagline: z.string().nullish(),
  description: z.string().nullish(),
  coverPath: z.string().nullish(),
  openMode: toolboxMode
})
export type ToolboxItem = z.infer<typeof toolboxItem>
const toolboxSelection = z.strictObject({ scope: z.string().min(1), code: toolboxCode })

export const enterpriseRequestSchemas = {
  'enterprise.toolbox.list': defineRoute({
    input: z.void(),
    output: z.object({ scope: z.string(), items: z.array(toolboxItem) })
  }),
  'enterprise.toolbox.cover': defineRoute({ input: toolboxSelection, output: z.string().nullable() }),
  'enterprise.toolbox.launch': defineRoute({
    input: toolboxSelection.extend({ external: z.boolean() }),
    output: z.object({ name: z.string(), url: z.string() }).nullable()
  }),
  'enterprise.personal.model_setup_status': defineRoute({
    input: z.void(),
    // output: z.enum(['not_synced', 'sync_failed', 'no_keys', 'no_models', 'ready'])
    output: z.enum(['not_synced', 'preparing', 'preparing_timeout', 'sync_failed', 'no_keys', 'no_models', 'ready'])
  }),
  'enterprise.personal.open_management_center': defineRoute({
    input: z.void(),
    output: z.enum(['opened', 'reauthorize', 'failed'])
  }),
  'enterprise.personal.open_model_portal': defineRoute({ input: z.void(), output: z.void() }),
  'enterprise.personal.sync_models': defineRoute({ input: z.void(), output: z.number().int().nullable() }),
  'enterprise.personal.update_display_name': defineRoute({
    input: z.strictObject({ showName: z.string().trim().min(1).max(100) }),
    output: z.discriminatedUnion('status', [
      z.strictObject({
        status: z.literal('updated'),
        account: z.strictObject({ username: z.string(), displayName: z.string() })
      }),
      z.strictObject({ status: z.enum(['authorization_required', 'unsupported']) })
    ])
  }),
  'enterprise.personal.authorize_display_name': defineRoute({
    input: z.void(),
    output: z.strictObject({ attemptId: z.string(), authorizationUrl: z.string() })
  }),
  'enterprise.personal.phone': defineRoute({
    input: z.void(),
    output: z.string().nullable()
  }),
  'enterprise.personal.details': defineRoute({
    input: z.void(),
    output: z.strictObject({ username: z.string(), displayName: z.string().nullable() }).nullable()
  }),
  'enterprise.personal.status': defineRoute({
    input: z.void(),
    output: z.strictObject({ signedIn: z.boolean(), expired: z.boolean().optional() })
  }),
  'enterprise.personal.oauth_start': defineRoute({
    input: z.void(),
    output: z.strictObject({ attemptId: z.string(), authorizationUrl: z.string() })
  }),
  'enterprise.personal.oauth_cancel': defineRoute({
    input: z.strictObject({ attemptId: z.string() }),
    output: z.boolean()
  }),
  'enterprise.personal.legacy_import': defineRoute({
    input: z.strictObject({ attemptId: z.string(), migrate: z.boolean() }),
    output: z.boolean()
  }),
  'enterprise.personal.oauth_status': defineRoute({
    input: z.void(),
    output: z.strictObject({
      attemptId: z.string().nullable(),
      phase: z.enum(['idle', 'waiting', 'authorizing', 'activating']),
      error: z.enum(['failed', 'denied', 'timeout']).nullable(),
      migration: z.strictObject({ username: z.string(), phase: z.enum(['prompt', 'migrating', 'failed']) }).nullable()
    })
  }),
  'enterprise.personal.change_account': defineRoute({
    input: z.strictObject({
      credentials: z.null(),
      confirmation: z.strictObject({
        title: z.string().max(120),
        message: z.string().max(400),
        cancel: z.string().max(80),
        proceed: z.string().max(80)
      })
    }),
    output: z.enum(['updated', 'cancelled', 'busy', 'recovered', 'relaunching', 'stop_failed'])
  }),
  'enterprise.status.get': defineRoute({ input: z.void(), output: enterpriseStatusSchema }),
  'enterprise.login.start': defineRoute({
    input: z.void(),
    output: z.strictObject({ authorizationUrl: z.string() })
  }),
  'enterprise.login.cancel': defineRoute({
    input: z.strictObject({ attemptId: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  'enterprise.session.logout': defineRoute({ input: z.void(), output: z.strictObject({ ok: z.boolean() }) }),
  'enterprise.skills.list': defineRoute({
    // force: UI 手动刷新时穿透主进程目录 TTL 缓存；默认空对象兼容旧窗口的无参调用
    input: z.strictObject({ force: z.boolean().optional() }).default({}),
    // [enterprise] installedSlugs：本地已安装的 org 技能 slug（对话框标记「已安装」状态）
    output: z.strictObject({ skills: z.array(orgSkillItemSchema), installedSlugs: z.array(z.string()) })
  }),
  'enterprise.skills.detail': defineRoute({
    input: z.strictObject({ id: z.number().int().positive() }),
    output: personalSkillDetailSchema
  }),
  'enterprise.skills.install': defineRoute({
    input: z.strictObject({ slug: z.string(), expectedVersion: z.string().optional() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  // eslint-disable-next-line data-schema-key/valid-key -- Preserve the existing IPC route name.
  'enterprise.skills.reportExec': defineRoute({
    input: z.strictObject({ slug: z.string(), detail: z.record(z.string(), z.unknown()).optional() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  // [enterprise] C2 停用拦截：渲染层构建技能注入前查询已停用 slug 列表
  // eslint-disable-next-line data-schema-key/valid-key -- Preserve the existing IPC route name.
  'enterprise.skills.listDisabled': defineRoute({
    input: z.void(),
    output: z.strictObject({ disabled: z.array(z.string()) })
  }),
  // [enterprise] C4 删除上报：用户卸载 org 技能时上报 deleted 事件
  // eslint-disable-next-line data-schema-key/valid-key -- Preserve the existing IPC route name.
  'enterprise.skills.reportDeleted': defineRoute({
    input: z.strictObject({ slug: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  // [enterprise] C3 组织可用性：登出后 org 资源标记不可用，重登恢复
  // eslint-disable-next-line data-schema-key/valid-key -- Preserve the existing IPC route name.
  'enterprise.status.orgUnavailable': defineRoute({
    input: z.void(),
    output: z.strictObject({ unavailable: z.boolean() })
  }),
  'enterprise.connectors.list': defineRoute({
    input: z.void(),
    output: z.strictObject({ connectors: z.array(orgConnectorItemSchema) })
  }),
  'enterprise.connectors.detail': defineRoute({
    input: z.strictObject({ id: z.number().int().positive() }),
    output: personalConnectorDetailSchema
  }),
  'enterprise.connectors.install': defineRoute({
    input: z.strictObject({ slug: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  'enterprise.engineers.list': defineRoute({
    input: z
      .strictObject({
        keyword: z.string().optional(),
        sort: z.enum(['default', 'latest', 'hot']).optional(),
        page: z.number().int().positive().optional(),
        pageSize: z.number().int().positive().max(100).optional()
      })
      .default({}),
    output: EngineerListResponseSchema.extend({ profiles: z.array(engineerProfileSchema) })
  }),
  'enterprise.engineers.detail': defineRoute({
    input: z.strictObject({ id: z.number().int().positive() }),
    output: EngineerDetailSchema
  }),
  'enterprise.engineers.icon': defineRoute({
    input: z.strictObject({ fileCode: z.string().regex(/^[a-f0-9]{32}$/i) }),
    output: z.string().nullable()
  }),
  'enterprise.engineers.recruit': defineRoute({
    input: z.strictObject({ id: z.number().int().positive(), version: z.string(), contentHash: z.string().optional() }),
    output: EngineerRecruitResultSchema
  }),
  'enterprise.engineers.mine': defineRoute({
    input: z.void(),
    output: z.array(engineerProfileSchema)
  }),
  'enterprise.engineers.toggle': defineRoute({
    input: z.strictObject({ agentId: z.string().min(1), isEnabled: z.boolean() }),
    output: engineerProfileSchema
  }),
  'enterprise.engineers.remove': defineRoute({
    input: z.strictObject({ agentId: z.string().min(1) }),
    output: z.void()
  }),
  'enterprise.engineers.check_updates': defineRoute({
    input: z.void(),
    output: EngineerVersionCheckResponseSchema
  }),
  'enterprise.engineers.update': defineRoute({
    input: z.strictObject({
      id: z.number().int().positive(),
      version: z.string(),
      contentHash: z.string(),
      targetVersion: z.string(),
      targetContentHash: z.string(),
      purpose: z.enum(['update', 'repair']).optional()
    }),
    output: EngineerRecruitResultSchema
  }),
  'enterprise.engineers.update_skill': defineRoute({
    input: z.strictObject({ officialSkillId: z.number().int().positive(), expectedVersion: z.string().optional() }),
    output: z.strictObject({ skillId: z.number().int().positive(), version: z.string(), contentHash: z.string() })
  }),
  'enterprise.engineers.preflight': defineRoute({
    input: z.strictObject({
      agentId: z.string().min(1),
      selectedMcpIds: z.array(z.string().min(1)).optional()
    }),
    output: EngineerPreflightResultSchema
  })
}

export type EnterpriseEventSchemas = {
  'enterprise.status_changed': EnterpriseStatus
}
