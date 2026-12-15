import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { LATEST_PRIVACY_POLICY_VERSION } from '@shared/utils/constants'

import { useIsPrivacyUpdateRequired } from '../useIsPrivacyUpdateRequired'

describe('useIsPrivacyUpdateRequired', () => {
  beforeEach(() => {
    MockUsePreferenceUtils.resetMocks()
  })

  it('keeps the upstream prompt disabled in MEA even with a stale policy and data collection enabled', () => {
    MockUsePreferenceUtils.setMultiplePreferenceValues({
      'app.privacy.data_collection.enabled': true,
      'app.privacy.policy_version': 'previous'
    })
    expect(renderHook(() => useIsPrivacyUpdateRequired()).result.current).toBe(false)

    MockUsePreferenceUtils.setPreferenceValue('app.privacy.policy_version', LATEST_PRIVACY_POLICY_VERSION)
    expect(renderHook(() => useIsPrivacyUpdateRequired()).result.current).toBe(false)

    MockUsePreferenceUtils.setMultiplePreferenceValues({
      'app.privacy.data_collection.enabled': false,
      'app.privacy.policy_version': 'previous'
    })
    expect(renderHook(() => useIsPrivacyUpdateRequired()).result.current).toBe(false)
  })
})
