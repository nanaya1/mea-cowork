import { ModelSelector, type ModelSelectorProps } from '@renderer/components/ModelSelector'
import { isManagedCherryCloudModel } from '@shared/data/presets/cherryai'

type WithoutComposition<T> = T extends unknown ? Omit<T, 'composition'> : never
export type CherryCloudModelSelectorProps = WithoutComposition<ModelSelectorProps>

export function CherryCloudModelSelector({ filter, ...props }: CherryCloudModelSelectorProps) {
  return (
    <ModelSelector
      {...props}
      filter={(model, provider) => !isManagedCherryCloudModel(model.providerId) && (filter?.(model, provider) ?? true)}
    />
  )
}
