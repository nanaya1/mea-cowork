import type { TokenUsageData } from '@cherrystudio/analytics-client'
import { BaseService, Injectable, Phase, ServicePhase } from '@main/core/lifecycle'

// Keep the service contract for existing callers without collecting or sending telemetry.
@Injectable('AnalyticsService')
@ServicePhase(Phase.WhenReady)
export class AnalyticsService extends BaseService {
  public trackTokenUsage(data: TokenUsageData): void {
    void data
  }

  public trackEvent(
    eventType: string,
    data: Record<string, string | number | boolean>,
    identity?: { distinctId: string; processPersonProfile: boolean }
  ): void {
    void eventType
    void data
    void identity
  }

  public trackAppUpdate(): Promise<void> {
    return Promise.resolve()
  }
}
