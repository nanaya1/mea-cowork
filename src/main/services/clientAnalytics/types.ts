export const CLIENT_EVENT_SCHEMA_VERSION = 1 as const

export type ClientEventType = 'APP_STARTED' | 'APP_USAGE_SUMMARY' | 'AUTH_PROCESSING_FAILED'

export type ClientInfo = {
  clientVersion: string
  versionCode: number
}

export type SystemInfo = {
  platform: 'windows' | 'macos' | 'linux' | 'unknown'
  osVersion: string
  processArch: 'x64' | 'arm64' | 'ia32' | 'arm' | 'other' | 'unknown'
  appLanguage: string
  cpuCores?: number
  memoryMB?: number
  screenResolution?: string
  scaleFactor?: number
}

export type ClientEvent = {
  eventId: string
  eventType: ClientEventType
  eventTime: string
  isReplay: boolean
  properties: Record<string, string | number | boolean>
}

export type ClientEventBatch = {
  schemaVersion: typeof CLIENT_EVENT_SCHEMA_VERSION
  mode: 'EVENTS'
  installationId: string
  runId: string
  clientInfo?: ClientInfo
  systemInfo?: SystemInfo
  events: [ClientEvent, ...ClientEvent[]]
}

export type AuthFailureStage = 'callback' | 'token' | 'profile' | 'session'
export type AuthFailureCode = 'TIMEOUT' | 'NETWORK_ERROR' | 'REQUEST_FAILED' | 'SESSION_FAILED' | 'UNKNOWN'

export type PersistedAnalyticsState = {
  installationId: string
  lastVersion?: string
  lastVersionCode?: number
  pending: ClientEventBatch[]
  activeRun?: {
    runId: string
    startedAt: string
    foregroundDurationSec: number
    hasInteraction: boolean
  }
}
