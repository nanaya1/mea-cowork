import { expect, test } from './fixtures/electron.fixture'

test('shows 雪浪工匠 on the signed-out welcome screen', async ({ mainWindow }) => {
  const welcome = mainWindow.getByRole('region', { name: /雪浪工匠/ })
  await expect(welcome.getByRole('heading', { level: 1 })).toContainText('雪浪工匠')
  await expect(welcome.getByRole('button')).toBeVisible()
  await expect(welcome).not.toContainText(/Cherry Studio|Cherry Cloud|\bMEA\b/i)
})
