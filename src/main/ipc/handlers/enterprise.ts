import { shell } from 'electron'

import { application } from '@application'
import { providerService } from '@data/services/ProviderService'
import { readPersonalProfileSelection } from '@main/core/preboot/personalProfileSelection'
import { getPersonalDataRoot } from '@main/core/preboot/userDataLocation'
import { engineerPreflightService } from '@main/enterprise/EngineerPreflightService'
import { officialAgentService } from '@main/enterprise/OfficialAgentService'
import {
  isOfficialEngineerMockEnabled,
  mockEngineerConnectorDetail,
  mockEngineerSkillDetail
} from '@main/enterprise/OfficialEngineerMock'
import {
  cancelPersonalOAuth,
  getPersonalOAuthStatus,
  personalAccountEndpoint,
  startPersonalOAuth
} from '@main/enterprise/personalAccountOAuth'
import {
  authorizePersonalDisplayNameEditing,
  changePersonalAccount,
  choosePersonalLegacyImport,
  getPersonalAccountDetails,
  getPersonalAccountPhone,
  getPersonalLegacyImportStatus,
  getPersonalModelSyncStatus,
  openPersonalManagementCenter,
  requirePersonalResourceSession,
  syncPersonalModelConfig,
  updatePersonalDisplayName,
  wasPersonalLoginExpired
} from '@main/enterprise/personalAccountRuntime'
import {
  installPersonalConnector,
  installPersonalSkill,
  listPersonalConnectors,
  listPersonalSkills,
  reportPersonalSkillExecution
} from '@main/enterprise/personalResourceCatalog'
import { PersonalResourceClient, PersonalResourceError } from '@main/enterprise/PersonalResourceClient'
import { openToolboxItem, readToolboxCover, refreshToolbox } from '@main/enterprise/toolboxCatalog'
import { t } from '@main/i18n'
import { XUELANG_PROVIDER_ID } from '@shared/data/presets/xuelang'
import { IpcError } from '@shared/ipc/errors/IpcError'
import type { enterpriseRequestSchemas } from '@shared/ipc/schemas/enterprise'
import type { IpcHandlersFor } from '@shared/ipc/types'

const isPersonalAccount = () => readPersonalProfileSelection(getPersonalDataRoot()).kind === 'account'

async function personalResourceRequest<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request()
  } catch (error) {
    if (!(error instanceof PersonalResourceError)) throw error
    const resourceError = error
    throw new IpcError(`PERSONAL_RESOURCE_${String(resourceError.kind).toUpperCase()}`, resourceError.message, {
      status: resourceError.status,
      retryable: resourceError.retryable === true
    })
  }
}

// [enterprise] T0 企业扩展 IPC 处理器。实现主体在 @main/enterprise/*。
export const enterpriseHandlers: IpcHandlersFor<typeof enterpriseRequestSchemas> = {
  'enterprise.toolbox.list': async () => refreshToolbox(isPersonalAccount()),
  'enterprise.toolbox.cover': readToolboxCover,
  'enterprise.toolbox.launch': openToolboxItem,
  'enterprise.personal.model_setup_status': async () => {
    const status = getPersonalModelSyncStatus()
    return status === 'no_models' && !providerService.getApiKeys(XUELANG_PROVIDER_ID, { enabled: true }).length
      ? 'no_keys'
      : status
  },
  'enterprise.personal.open_management_center': async () => openPersonalManagementCenter(),
  'enterprise.personal.open_model_portal': async () => {
    await shell.openExternal(new URL('/model/keys', personalAccountEndpoint()).href)
  },
  'enterprise.personal.sync_models': async () => syncPersonalModelConfig(),
  'enterprise.personal.update_display_name': async ({ showName }) => updatePersonalDisplayName(showName),
  'enterprise.personal.authorize_display_name': async () => authorizePersonalDisplayNameEditing(),
  'enterprise.personal.phone': async () => getPersonalAccountPhone(),
  'enterprise.personal.details': async () => getPersonalAccountDetails(),
  'enterprise.personal.status': async () => ({
    signedIn: readPersonalProfileSelection(getPersonalDataRoot()).kind === 'account',
    expired: wasPersonalLoginExpired()
  }),
  'enterprise.personal.oauth_start': async () =>
    startPersonalOAuth(
      async (profile) =>
        (await changePersonalAccount(profile, {
          cancel: t('dialog.legacy_upgrade.cancel'),
          proceed: t('dialog.personal_profile.stop_and_switch')
        })) === 'updated'
    ),
  'enterprise.personal.oauth_cancel': async ({ attemptId }) => cancelPersonalOAuth(attemptId),
  'enterprise.personal.oauth_status': async () => ({
    ...getPersonalOAuthStatus(),
    migration: getPersonalLegacyImportStatus()
  }),
  'enterprise.personal.legacy_import': async ({ attemptId, migrate }) =>
    getPersonalOAuthStatus().attemptId === attemptId && choosePersonalLegacyImport(migrate),
  'enterprise.personal.change_account': async ({ confirmation }) => changePersonalAccount(null, confirmation),
  'enterprise.status.get': async () => application.get('EnterprisePlugin').auth.getStatus(),
  'enterprise.login.start': async () => application.get('EnterprisePlugin').auth.startLogin(),
  'enterprise.login.cancel': async ({ attemptId }) => application.get('EnterprisePlugin').auth.cancelLogin(attemptId),
  'enterprise.session.logout': async () => {
    application.get('EnterprisePlugin').auth.logout()
    return { ok: true }
  },
  // [enterprise] installedSlugs：随目录返回已装状态（对话框据此标记「已安装」）
  // force：UI 手动刷新穿透目录 TTL 缓存
  'enterprise.skills.list': async ({ force }) => {
    if (isPersonalAccount()) return listPersonalSkills()
    const plugin = application.get('EnterprisePlugin')
    return { skills: await plugin.skills.list(force === true), installedSlugs: plugin.skills.installedSlugs() }
  },
  'enterprise.skills.detail': async ({ id }) => {
    if (isOfficialEngineerMockEnabled()) {
      const item = mockEngineerSkillDetail(id)
      return {
        id: item.id,
        slug: item.slug,
        name: item.name,
        displayName: item.displayName,
        description: item.description,
        iconFileCode: item.iconFileCode,
        status: item.status,
        enabled: item.enabled,
        version: item.version!,
        contentHash: item.contentHash!,
        packageFileCode: item.packageFileCode!,
        author: item.author,
        updateTime: item.updateTime,
        downloadCount: item.downloadCount,
        categories: item.categories,
        tagItems: item.tagItems
      }
    }
    if (!isPersonalAccount()) throw new Error('当前账号无法访问雪浪工匠资源详情')
    const client = new PersonalResourceClient(requirePersonalResourceSession())
    return client.getSkill(String(id))
  },
  'enterprise.skills.install': async ({ slug, expectedVersion }) => {
    if (isPersonalAccount()) await installPersonalSkill(slug, expectedVersion)
    else await application.get('EnterprisePlugin').skills.install(slug, expectedVersion)
    return { ok: true }
  },
  'enterprise.skills.reportExec': async ({ slug, detail }) => {
    if (isPersonalAccount()) await reportPersonalSkillExecution(slug)
    else void application.get('EnterprisePlugin').skills.reportExec(slug, detail)
    return { ok: true }
  },
  // [enterprise] copy 模式：已安装副本不受目录停用影响。
  // 'enterprise.skills.listDisabled': async () => ({
  //   disabled: await application.get('EnterprisePlugin').skills.listDisabled()
  // }),
  'enterprise.skills.listDisabled': async () => ({ disabled: [] }),
  // [enterprise] copy 模式保留旧路由兼容已打开窗口，但不再上报或写删除墓碑。
  // 'enterprise.skills.reportDeleted': async ({ slug }) => {
  //   await application.get('EnterprisePlugin').skills.reportDeleted(slug)
  //   return { ok: true }
  // },
  'enterprise.skills.reportDeleted': async () => ({ ok: true }),
  // [enterprise] copy 模式：登出不影响已安装副本，旧 unavailable 状态不再生效。
  // 'enterprise.status.orgUnavailable': async () => {
  //   const { orgStateStore } = await import('@main/enterprise/OrgStateStore')
  //   return { unavailable: orgStateStore.snapshotUnavailable() }
  // },
  'enterprise.status.orgUnavailable': async () => ({ unavailable: false }),
  'enterprise.connectors.list': async () =>
    isPersonalAccount()
      ? listPersonalConnectors()
      : { connectors: await application.get('EnterprisePlugin').connectors.list() },
  'enterprise.connectors.detail': async ({ id }) => {
    if (isOfficialEngineerMockEnabled()) {
      const item = mockEngineerConnectorDetail(id)
      return {
        id: item.id,
        slug: item.slug,
        name: item.name,
        displayName: item.displayName,
        description: item.description,
        iconFileCode: item.iconFileCode,
        status: item.status,
        enabled: item.enabled,
        version: item.version,
        transportType: item.transportType ?? 'sse',
        baseUrl: item.baseUrl,
        configJson: item.configJson
      }
    }
    if (!isPersonalAccount()) throw new Error('当前账号无法访问雪浪工匠资源详情')
    const client = new PersonalResourceClient(requirePersonalResourceSession())
    return client.getConnector(String(id))
  },
  'enterprise.connectors.install': async ({ slug }) => {
    if (isPersonalAccount()) await installPersonalConnector(slug)
    else await application.get('EnterprisePlugin').connectors.install(slug)
    return { ok: true }
  },
  'enterprise.engineers.list': async (query) => personalResourceRequest(() => officialAgentService.list(query)),
  'enterprise.engineers.detail': async ({ id }) => personalResourceRequest(() => officialAgentService.detail(id)),
  'enterprise.engineers.icon': async ({ fileCode }) =>
    isOfficialEngineerMockEnabled()
      ? null
      : personalResourceRequest(() => new PersonalResourceClient(requirePersonalResourceSession()).readIcon(fileCode)),
  'enterprise.engineers.recruit': async (command) =>
    personalResourceRequest(() => officialAgentService.recruit(command)),
  'enterprise.engineers.mine': async () => personalResourceRequest(() => officialAgentService.listMine()),
  'enterprise.engineers.toggle': async ({ agentId, isEnabled }) => officialAgentService.setEnabled(agentId, isEnabled),
  'enterprise.engineers.remove': async ({ agentId }) => {
    await officialAgentService.remove(agentId)
  },
  'enterprise.engineers.check_updates': async () => personalResourceRequest(() => officialAgentService.checkUpdates()),
  'enterprise.engineers.update': async (command) => personalResourceRequest(() => officialAgentService.update(command)),
  'enterprise.engineers.update_skill': async ({ officialSkillId, expectedVersion }) =>
    personalResourceRequest(() => officialAgentService.updateSkill(officialSkillId, expectedVersion)),
  'enterprise.engineers.preflight': async ({ agentId, selectedMcpIds }) =>
    selectedMcpIds === undefined
      ? engineerPreflightService.check(agentId)
      : engineerPreflightService.checkWithRuntime(agentId, undefined, selectedMcpIds)
}
