import path from 'node:path'

import { app, dialog } from 'electron'

import { application } from '@application'
import {
  findLegacyUpgradeProfile,
  inspectLegacyProfile,
  restoreInterruptedPortableTraySetting
} from '@data/migration/legacyUpgrade'
import { loggerService } from '@logger'
import { isPortable } from '@main/core/platform'
import { bootConfigService } from '@main/data/bootConfig'
import { resolveSystemLanguage, t } from '@main/i18n'

import { getNormalizedExecutablePath } from './userDataLocation'

const logger = loggerService.withContext('LegacyUpgradeGate')

// Profile selection and custom roots have already been resolved by enterprise startup.
export async function checkEnterpriseProfileForUpgrade(): Promise<'handled' | 'skipped'> {
  try {
    const state = inspectLegacyProfile(application.getPath('app.userdata'), application.getPath('app.database.file'))
    if (state !== 'legacy') return 'skipped'
    throw new Error('The selected enterprise profile still contains unconverted data.')
  } catch (error) {
    logger.error('Cannot open selected enterprise profile for upgrade', error as Error)
    await app.whenReady()
    const language = resolveSystemLanguage(app.getLocale())
    dialog.showErrorBox(
      t('dialog.legacy_upgrade.title', undefined, language),
      t('dialog.legacy_upgrade.error', { error: error instanceof Error ? error.message : String(error) }, language)
    )
    application.quit()
    return 'handled'
  }
}

export async function runLegacyUpgradeGate(): Promise<'handled' | 'skipped'> {
  try {
    if (app.isPackaged && process.platform === 'win32' && isPortable) {
      const executable = application.getPath('app.portable_executable')
      if (
        executable &&
        restoreInterruptedPortableTraySetting(executable, path.join(path.dirname(executable), 'data')) === 'busy'
      ) {
        application.quit()
        return 'handled'
      }
    }
    const profile = findLegacyUpgradeProfile()
    if (!profile) return 'skipped'
    if (profile.kind === 'recover') {
      const previous = bootConfigService.get('app.user_data_path')
      bootConfigService.set('app.user_data_path', { ...previous, [getNormalizedExecutablePath()]: profile.path })
      try {
        bootConfigService.persist()
      } catch (error) {
        bootConfigService.set('app.user_data_path', previous)
        throw error
      }
      application.relaunch()
      return 'handled'
    }
    await app.whenReady()
    const language = resolveSystemLanguage(app.getLocale())
    // MEA:legacy-migration Block unmigrated data without offering a third-party installer.
    await dialog.showMessageBox({
      type: 'warning',
      message: t('dialog.legacy_upgrade.title', undefined, language),
      buttons: [t('dialog.legacy_upgrade.quit', undefined, language)]
    })
  } catch (error) {
    logger.error('Cannot complete legacy upgrade check', error as Error)
    await app.whenReady()
    const language = resolveSystemLanguage(app.getLocale())
    dialog.showErrorBox(
      t('dialog.legacy_upgrade.title', undefined, language),
      t('dialog.legacy_upgrade.error', { error: error instanceof Error ? error.message : String(error) }, language)
    )
  }
  application.quit()
  return 'handled'
}
