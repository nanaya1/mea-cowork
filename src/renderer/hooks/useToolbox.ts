import useSWR from 'swr'

import { ipcApi } from '@renderer/ipc'

export function useToolbox() {
  return useSWR('enterprise.toolbox.list', () => ipcApi.request('enterprise.toolbox.list'), {
    shouldRetryOnError: false,
    dedupingInterval: 0,
    focusThrottleInterval: 0
  })
}
