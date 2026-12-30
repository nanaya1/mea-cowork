import type { AuthFailureCode, AuthFailureStage } from './types'

type AuthFailureReporter = (stage: AuthFailureStage, errorCode: AuthFailureCode) => void

let reporter: AuthFailureReporter | undefined

export function registerClientAuthFailureReporter(next: AuthFailureReporter): () => void {
  reporter = next
  return () => {
    if (reporter === next) reporter = undefined
  }
}

export function reportClientAuthFailure(stage: AuthFailureStage, errorCode: AuthFailureCode): void {
  reporter?.(stage, errorCode)
}
