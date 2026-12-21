import { expect, it } from 'vitest'

import { ipcRequestSchemas } from '@shared/ipc/schemas/ipcSchemas'

it('does not expose retired cloud routes in the desktop IPC contract', () => {
  expect(Object.keys(ipcRequestSchemas).filter((route) => route.startsWith('cherry_cloud.'))).toEqual([])
  expect(Object.keys(ipcRequestSchemas).some((route) => route.startsWith('xuelang.'))).toBe(true)
})
