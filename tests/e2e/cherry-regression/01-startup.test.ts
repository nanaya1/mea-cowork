import { caseDefinition } from '../../../scripts/cherry-regression-test/cases'
import { APP_READY_SELECTOR } from '../../../scripts/e2e/appReady'
import { expect, test } from './fixture'

test(...caseDefinition('S-01'), async ({ mainWindow: page }) => {
  await expect(page).toHaveTitle('雪浪工匠')
  await expect(page.locator('#root')).toBeVisible()
  await expect.poll(async () => (await page.locator('body').innerText()).trim().length).toBeGreaterThan(0)
  await expect(page.locator(APP_READY_SELECTOR).first()).toBeVisible()
  await expect(page.getByText(/white screen|renderer process gone|uncaught exception/i)).toHaveCount(0)

  await page.screenshot({ path: test.info().outputPath('startup.png'), fullPage: true })
})
