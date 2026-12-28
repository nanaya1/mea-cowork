import { describe, expect, it, vi } from 'vitest'

import { desktopRegionService } from '../DesktopRegionService'

vi.mock('@main/utils/appEdition', () => ({ getPackageEdition: () => 'cn' }))

describe('MEA desktop edition', () => {
  it('uses the installed package edition without contacting a cloud service', () => {
    expect(desktopRegionService.getEdition()).toBe('cn')
  })
})
