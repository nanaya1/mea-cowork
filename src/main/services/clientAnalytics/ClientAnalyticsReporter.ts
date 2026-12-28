import { readPersonalProfileSelection } from '@main/core/preboot/personalProfileSelection'
import { getPersonalDataRoot } from '@main/core/preboot/userDataLocation'
import { personalAccountEndpoint } from '@main/enterprise/personalAccountOAuth'
import { requirePersonalResourceSession } from '@main/enterprise/personalAccountRuntime'

import type { ClientEventBatch } from './types'

const REPORT_PATH = '/api/v1/client/event/report' as const

export class ClientAnalyticsReporter {
  async send(batch: ClientEventBatch, anonymous = false): Promise<boolean> {
    const signal = AbortSignal.timeout(15_000)
    const profile = readPersonalProfileSelection(getPersonalDataRoot())
    if (!anonymous && profile.kind === 'account') {
      const session = requirePersonalResourceSession()
      const response = await session.request(REPORT_PATH, signal, batch)
      return response.ok
    }

    const response = await fetch(`${personalAccountEndpoint()}${REPORT_PATH}`, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batch),
      signal
    })
    return response.ok
  }
}
