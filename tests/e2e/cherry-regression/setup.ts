import type { Page } from '@playwright/test'

import { requireWorkspace } from '../../../scripts/e2e/appReady'
import { dismissTransientDialogs, selectSidebarApp } from './navigation'

export async function prepareScenario(page: Page): Promise<void> {
  await requireWorkspace(page)
  await dismissTransientDialogs(page)
  await page.evaluate(async () => {
    await window.api.preference.setMultiple({
      'app.language': 'en-US',
      'app.privacy.data_collection.enabled': false,
      'feature.quick_assistant.enabled': false,
      'feature.selection.enabled': false
    })
  })
  await selectSidebarApp(page, 'Chat')
}
