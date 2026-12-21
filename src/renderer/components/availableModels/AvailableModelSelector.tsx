import { ModelSelector, type ModelSelectorProps } from '@renderer/components/ModelSelector'

import { useAvailableModelFilter } from './useAvailableModelSelectorData'

type WithoutComposition<T> = T extends unknown ? Omit<T, 'composition'> : never
export type AvailableModelSelectorProps = WithoutComposition<ModelSelectorProps>

export function AvailableModelSelector({ filter, ...props }: AvailableModelSelectorProps) {
  const availableFilter = useAvailableModelFilter(filter)
  return <ModelSelector {...props} filter={availableFilter} />
}
