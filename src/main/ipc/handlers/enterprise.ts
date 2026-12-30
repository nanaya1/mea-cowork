import { shell } from 'electron'

import { application } from '@application'
import { providerService } from '@data/services/ProviderService'
import { readPersonalProfileSelection } from '@main/core/preboot/personalProfileSelection'
import { getPersonalDataRoot, isProfileIsolationRuntime } from '@main/core/preboot/userDataLocation'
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
import { openToolboxItem, readToolboxCover, refreshToolbox } from '@main/enterprise/toolboxCatalog'
import { t } from '@main/i18n'
import { XUELANG_PROVIDER_ID } from '@shared/data/presets/xuelang'
import type { enterpriseRequestSchemas } from '@shared/ipc/schemas/enterprise'
import type { IpcHandlersFor } from '@shared/ipc/types'

const isPersonalAccount = () =>
  !isProfileIsolationRuntime() && readPersonalProfileSelection(getPersonalDataRoot()).kind === 'account'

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
  'enterprise.personal.status': async () => {
    // Profile-isolated (enterprise) runs are authenticated by the Java profile
    // gate before the main window opens; the personal sign-in gate does not apply
    // and the personal data root is never initialized there.
    if (isProfileIsolationRuntime()) return { signedIn: false, expired: false, isolation: true }
    return {
      signedIn: readPersonalProfileSelection(getPersonalDataRoot()).kind === 'account',
      expired: wasPersonalLoginExpired()
    }
  },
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
  'enterprise.knowledge_connectors.list': async () => ({
    connectors: await application.get('EnterprisePlugin').externalConnectors.list()
  }),
  'enterprise.knowledge_connectors.set_active': async ({ resourceKey, active }) =>
    application.get('EnterprisePlugin').externalConnectors.setActive(resourceKey, active),
  'enterprise.models.sync': async () => application.get('EnterprisePlugin').syncCoworkModelConfig(),
  'enterprise.skills.list_resources': async () => {
    const catalog = application.get('EnterprisePlugin').skills
    return { skills: await catalog.listResources(), installedKeys: catalog.installedResourceKeys() }
  },
  'enterprise.skills.install_resource': async ({ resourceKey }) => {
    await application.get('EnterprisePlugin').skills.installResource(resourceKey)
    return { ok: true }
  },
  'enterprise.skills.remove_resource': async ({ resourceKey }) => {
    await application.get('EnterprisePlugin').skills.removeResource(resourceKey)
    return { ok: true }
  },
  'enterprise.connectors.list_resources': async () => {
    const catalog = application.get('EnterprisePlugin').connectors
    return { connectors: await catalog.listResources(), installedKeys: catalog.installedResourceKeys() }
  },
  'enterprise.connectors.install_resource': async ({ resourceKey }) => {
    await application.get('EnterprisePlugin').connectors.installResource(resourceKey)
    return { ok: true }
  },
  'enterprise.verification.get': async () => application.get('EnterprisePlugin').auth.getVerificationStatus(),
  'enterprise.verification.retry': async () => {
    await application.get('EnterprisePlugin').auth.retryVerification()
  },
  'enterprise.status.get': async () => application.get('EnterprisePlugin').auth.getStatus(),
  'enterprise.login.start': async () => application.get('EnterprisePlugin').auth.startLogin(),
  'enterprise.login.password': async ({ identifier, password }) => {
    await application.get('EnterprisePlugin').auth.passwordLogin(identifier, password)
    return { ok: true }
  },
  'enterprise.login.cancel': async ({ attemptId }) => application.get('EnterprisePlugin').auth.cancelLogin(attemptId),
  'enterprise.session.logout': async () => application.get('EnterprisePlugin').auth.logout(),
  // [enterprise] installedSlugs：随目录返回已装状态（对话框据此标记「已安装」）
  // force：UI 手动刷新穿透目录 TTL 缓存
  'enterprise.skills.list': async ({ force }) => {
    if (isPersonalAccount()) return listPersonalSkills()
    const plugin = application.get('EnterprisePlugin')
    return { skills: await plugin.skills.list(force === true), installedSlugs: plugin.skills.installedSlugs() }
  },
  'enterprise.skills.install': async ({ slug, expectedVersion }) => {
    if (isPersonalAccount()) await installPersonalSkill(slug, expectedVersion)
    else await application.get('EnterprisePlugin').skills.install(slug)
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
  'enterprise.connectors.install': async ({ slug }) => {
    if (isPersonalAccount()) await installPersonalConnector(slug)
    else await application.get('EnterprisePlugin').connectors.install(slug)
    return { ok: true }
  }
}
