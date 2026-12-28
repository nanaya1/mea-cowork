import { useCherryAccountSession } from '@renderer/hooks/useCherryAccountSession'

/** Plans preserve last-known paid display; current entitlement decisions also require isPlansReady. */
export function useCherryCloudPlans(enabled = true) {
  void enabled
  const session = useCherryAccountSession(enabled)
  const plansQuery = {
    data: undefined,
    error: undefined,
    isLoading: false,
    isValidating: false,
    mutate: async () => undefined
  }
  return { session, plansQuery, activePaid: undefined, upcomingPaid: undefined, isPlansReady: false, plansFreshness: 'unknown' as const }
}

/** China-edition Subscribe dot, quiet while current-account plans are unknown. */
export function useCherryCloudSubscribeReminder(): boolean {
  return false
}

/** China-edition Subscribe offer for a user without a paid plan, quiet while current-account plans are unknown. */
export function useCherryCloudSubscriptionOffer(enabled: boolean): boolean {
  void enabled
  return false
}
