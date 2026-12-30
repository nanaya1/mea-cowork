import { describe, expect, it } from 'vitest'

import {
  EngineerDetailSchema,
  EngineerListResponseSchema,
  EngineerRecruitResultSchema,
  EngineerVersionCheckResponseSchema
} from '@shared/data/types/officialEngineer'

import {
  mockEngineerDetail,
  mockEngineerList,
  mockEngineerRecruit,
  mockEngineerSnapshotForLocal,
  mockEngineerUpdate,
  mockEngineerVersionCheck
} from '../OfficialEngineerMock'

describe('OfficialEngineerMock', () => {
  it('returns catalog cards and details that satisfy the client contract', () => {
    expect(EngineerListResponseSchema.parse(mockEngineerList({ page: 1, pageSize: 20 })).items).toHaveLength(3)
    expect(
      mockEngineerList({ page: 1, pageSize: 20 }, [
        {
          agentId: 'agent-9101',
          officialId: 9101,
          currentVersion: '1.0.0',
          currentContentHash: '0'.repeat(64),
          currentSnapshotId: 'snapshot-9101',
          isEnabled: true
        }
      ]).items.find((item) => item.id === 9101)?.version
    ).toBe('1.1.0')
    expect(EngineerDetailSchema.parse(mockEngineerDetail(9101, false)).skills).toHaveLength(1)
    expect(EngineerDetailSchema.parse(mockEngineerDetail(9101, false)).connectors).toHaveLength(4)
    expect(EngineerDetailSchema.parse(mockEngineerDetail(9101, true)).connectors).toHaveLength(4)
    expect(mockEngineerDetail(9101, true).connectors.every((connector) => connector.version === '1.1.0')).toBe(true)
  })

  it('keeps executable resources out of the local mock snapshot', () => {
    const recruit = EngineerRecruitResultSchema.parse(mockEngineerRecruit(9101, '1.0.0'))
    const local = mockEngineerSnapshotForLocal(recruit.snapshot)

    expect(local.skills).toEqual([])
    expect(local.connectors).toEqual([])
    expect(local.id).toBe(recruit.snapshot.id)
    expect(local.contentHash).toBe(recruit.contentHash)
  })

  it('supports the update check and update target used by the detail page', () => {
    const recruited = mockEngineerRecruit(9101, '1.0.0')
    const check = EngineerVersionCheckResponseSchema.parse(
      mockEngineerVersionCheck([{ id: 9101, version: recruited.snapshot.version, contentHash: recruited.contentHash }])
    )

    expect(check.items[0]).toMatchObject({ id: 9101, latestVersion: '1.1.0', updateAvailable: true })
    const updated = EngineerRecruitResultSchema.parse(
      mockEngineerUpdate(9101, {
        targetVersion: check.items[0].latestVersion!,
        targetContentHash: mockEngineerDetail(9101, true).contentHash!
      })
    )
    expect(updated.snapshot.version).toBe('1.1.0')
  })
})
