import type { Model, UniqueModelId } from '@shared/data/types/model'

/** Signs in from a picker row; resolves false when the user cancels or sign-in fails, which is reported. */
export async function signInFromPicker(): Promise<boolean> {
  return false
}

/** Signs in from a locked row, then returns its model once this picker may use it, so the click can finish. */
export async function signInForModel(modelId: UniqueModelId, agent: boolean): Promise<Model | undefined> {
  void modelId
  void agent
  return undefined
}
