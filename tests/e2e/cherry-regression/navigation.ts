import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

import { requireWorkspace } from '../../../scripts/e2e/appReady'

// Keep existing scenario imports working after the guest flow was retired.
export { requireWorkspace as dismissOnboarding }

export async function dismissTransientDialogs(page: Page): Promise<void> {
  // Escape also closes popovers; repeated presses let nested dialogs finish their exit animations.
  await page.keyboard.press('Escape')
  await expect
    .poll(
      async () => {
        const count = await page.getByRole('dialog').count()
        if (count > 0) await page.keyboard.press('Escape')
        return count
      },
      { timeout: 10_000 }
    )
    .toBe(0)
}

export async function openLaunchpad(page: Page): Promise<void> {
  await requireWorkspace(page)
  await page.getByRole('button', { name: 'Launchpad', exact: true }).last().click()
  await expect(page.getByRole('heading', { name: 'Apps', exact: true })).toBeVisible()
}

export async function openLaunchpadApp(page: Page, name: string): Promise<void> {
  await openLaunchpad(page)
  await page.getByRole('button', { name, exact: true }).last().click()
}

export async function selectSidebarApp(page: Page, name: string): Promise<void> {
  await requireWorkspace(page)
  const targetView = {
    Chat: '[data-ui="chat.view"]:visible',
    Settings: '[data-ui="settings.view"]:visible',
    Work: '[data-ui="agent.view"]:visible'
  }[name]
  if (
    await page
      .locator('[data-ui="settings.view"]:visible')
      .isVisible()
      .catch(() => false)
  ) {
    await page.getByRole('button', { name: 'Back', exact: true }).first().click()
    await expect(page.getByRole('button', { name: 'Chat', exact: true }).first()).toBeVisible()
  }
  const sidebarButton = page.getByRole('button', { name, exact: true }).first()
  if (await sidebarButton.isVisible().catch(() => false)) {
    await sidebarButton.click({ noWaitAfter: true })
  } else {
    const back = page.getByRole('button', { name: 'Back', exact: true }).first()
    if (await back.isVisible().catch(() => false)) {
      await back.click()
      await sidebarButton.waitFor({ state: 'visible', timeout: 30_000 }).catch(() => undefined)
    }
    if (await sidebarButton.isVisible().catch(() => false)) {
      await sidebarButton.click({ noWaitAfter: true })
    } else {
      await openLaunchpad(page)
      await page.getByRole('button', { name, exact: true }).last().click({ noWaitAfter: true })
    }
  }
  if (targetView) await expect(page.locator(targetView).first()).toBeVisible({ timeout: 30_000 })
}
