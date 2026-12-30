import { afterEach, describe, expect, it, vi } from 'vitest'

import { registerClientAuthFailureReporter, reportClientAuthFailure } from '../ClientAnalyticsBridge'

describe('ClientAnalyticsBridge', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('forwards authentication failures and unregisters the reporter', () => {
    const reporter = vi.fn()
    const dispose = registerClientAuthFailureReporter(reporter)

    reportClientAuthFailure('token', 'REQUEST_FAILED')
    expect(reporter).toHaveBeenCalledWith('token', 'REQUEST_FAILED')

    dispose()
    reportClientAuthFailure('profile', 'NETWORK_ERROR')
    expect(reporter).toHaveBeenCalledTimes(1)
  })
})
