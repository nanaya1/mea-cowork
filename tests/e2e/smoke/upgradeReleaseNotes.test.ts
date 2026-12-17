import { inc } from 'semver'

import type { IpcResult } from '@shared/ipc/errors/IpcError'
import type { OutputFor } from '@shared/ipc/types'

import { collectUpgradeReleases } from '../../../src/renderer/utils/upgradeReleaseNotes'
import { expect, test } from './fixtures/electron.fixture'

test('keeps the update feed notes when release history is unavailable, including after retry', async ({
  electronApp,
  mainWindow
}) => {
  const installed = await electronApp.evaluate(({ app }) => app.getVersion())
  const target = { version: inc(installed, 'patch')!, releaseNotes: '- Restart required' }
  const remote = await mainWindow.evaluate(() => window.api.ipcApi.request('app.updater.release_notes.get'))
  expect(remote).toEqual({ ok: true, data: null })

  const requestUpgradeNotes = () =>
    mainWindow.evaluate(
      (targetVersion) => window.api.ipcApi.request('app.updater.upgrade_notes.get', { targetVersion }),
      target.version
    )
  const first = (await requestUpgradeNotes()) as IpcResult<OutputFor<'app.updater.upgrade_notes.get'>>
  expect(first).toEqual({
    ok: true,
    data: { fromVersion: installed, toVersion: target.version, historyStatus: 'unavailable', releases: [] }
  })
  expect(await requestUpgradeNotes()).toEqual(first)
  if (!first.ok) throw new Error('Failed to read upgrade notes')
  expect(collectUpgradeReleases(first.data.fromVersion, target, first.data.releases)).toEqual([target])
})
