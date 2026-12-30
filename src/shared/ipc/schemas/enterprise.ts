import * as z from 'zod'

import { defineRoute } from '../define'

// [enterprise] T0 企业扩展 IPC 契约。

export const enterpriseStatusSchema = z.strictObject({
  phase: z.enum(['signed-out', 'authorizing', 'signed-in', 'switching']),
  // [enterprise] authMode 仅支持管理端 PKCE OAuth。
  // authMode: z.enum(['management-oauth', 'management-exchange', 'official-direct']) // [enterprise] 旧多模式 schema 已删除
  authMode: z.enum([
    'management-java',
    'management-oauth',
    'management-cookie',
    'management-exchange',
    'official-direct'
  ]),
  displayName: z.string().nullable(),
  phone: z.string().nullable(),
  role: z.string().nullable(),
  loginAttemptId: z.string().nullable().optional(),
  loginStartedAt: z.number().nullable().optional(),
  loginError: z.string().nullable().optional()
})

export type EnterpriseStatus = z.infer<typeof enterpriseStatusSchema>

export const externalKnowledgeConnectorItemSchema = z.strictObject({
  resourceKey: z.string().min(1),
  id: z.string().min(1),
  name: z.string(),
  description: z.string(),
  kind: z.string(),
  serverId: z.string().nullable(),
  isActive: z.boolean()
})
export type ExternalKnowledgeConnectorItem = z.infer<typeof externalKnowledgeConnectorItemSchema>

const enterpriseVerificationStatusSchema = z.strictObject({
  owner: z.string(),
  revision: z.number().int().nonnegative(),
  state: z.enum(['unknown', 'verified', 'unavailable', 'blocked', 'switching']),
  reason: z.string().optional()
})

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

export const toolboxCode = z.string().regex(/^[a-z][a-z0-9_-]{1,49}$/)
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
    output: z.strictObject({
      signedIn: z.boolean(),
      expired: z.boolean().optional(),
      /** True when the personal sign-in gate does not apply (enterprise profile isolation). */
      isolation: z.boolean().optional()
    })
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
  'enterprise.knowledge_connectors.list': defineRoute({
    input: z.void(),
    output: z.strictObject({ connectors: z.array(externalKnowledgeConnectorItemSchema) })
  }),
  'enterprise.knowledge_connectors.set_active': defineRoute({
    input: z.strictObject({ resourceKey: z.string().min(1), active: z.boolean() }),
    output: externalKnowledgeConnectorItemSchema
  }),
  'enterprise.models.sync': defineRoute({ input: z.void(), output: z.boolean() }),
  'enterprise.skills.list_resources': defineRoute({
    input: z.void(),
    output: z.strictObject({ skills: z.array(z.unknown()), installedKeys: z.array(z.string()) })
  }),
  'enterprise.skills.install_resource': defineRoute({
    input: z.strictObject({ resourceKey: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  'enterprise.skills.remove_resource': defineRoute({
    input: z.strictObject({ resourceKey: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  'enterprise.connectors.list_resources': defineRoute({
    input: z.void(),
    output: z.strictObject({ connectors: z.array(z.unknown()), installedKeys: z.array(z.string()) })
  }),
  'enterprise.connectors.install_resource': defineRoute({
    input: z.strictObject({ resourceKey: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  'enterprise.verification.get': defineRoute({ input: z.void(), output: enterpriseVerificationStatusSchema }),
  'enterprise.verification.retry': defineRoute({ input: z.void(), output: z.void() }),
  'enterprise.status.get': defineRoute({ input: z.void(), output: enterpriseStatusSchema }),
  'enterprise.login.start': defineRoute({
    input: z.void(),
    output: z.strictObject({ authorizationUrl: z.string() })
  }),
  'enterprise.login.password': defineRoute({
    input: z.strictObject({ identifier: z.string().min(1), password: z.string().min(1) }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  'enterprise.login.cancel': defineRoute({
    input: z.strictObject({ attemptId: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  }),
  'enterprise.session.logout': defineRoute({
    input: z.void(),
    output: z.strictObject({ state: z.enum(['switching', 'signed-out']), revocationWarning: z.string().nullable() })
  }),
  'enterprise.skills.list': defineRoute({
    // force: UI 手动刷新时穿透主进程目录 TTL 缓存；默认空对象兼容旧窗口的无参调用
    input: z.strictObject({ force: z.boolean().optional() }).default({}),
    // [enterprise] installedSlugs：本地已安装的 org 技能 slug（对话框标记「已安装」状态）
    output: z.strictObject({ skills: z.array(orgSkillItemSchema), installedSlugs: z.array(z.string()) })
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
  'enterprise.connectors.install': defineRoute({
    input: z.strictObject({ slug: z.string() }),
    output: z.strictObject({ ok: z.boolean() })
  })
}

export type EnterpriseEventSchemas = {
  'enterprise.status_changed': EnterpriseStatus
  'enterprise.verification_changed': z.infer<typeof enterpriseVerificationStatusSchema>
}
