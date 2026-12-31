import type { Page } from '@playwright/test'

export const APP_READY_SELECTOR =
  '#personal-login-title:visible, [data-ui~="app.content"]:visible, [data-ui~="app.shell"]:visible'

export async function requireWorkspace(page: Page): Promise<void> {
  const surface = page
    .locator(`${APP_READY_SELECTOR}, [data-ui~="settings.view"]:visible, #personal-migration-title:visible`)
    .first()
  const id = await surface.evaluate((element) => element.id, undefined, { timeout: 30_000 })
  if (id === 'personal-login-title') {
    throw new Error('Sign-in required: this regression scenario needs a signed-in workspace in the test profile.')
  }
  if (id === 'personal-migration-title') {
    throw new Error('Profile migration pending: the test workspace is not ready.')
  }
}
