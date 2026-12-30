import { describe, expect, it } from 'vitest'

import {
  getEngineerRecruitConnectorAction,
  getEngineerRecruitConnectorStatus,
  getEngineerRecruitConnectorStatusLabel,
  getEngineerRecruitSkillCacheLabel
} from '../EngineerRecruitDialogs'

describe('EngineerRecruitDialogs preparation status helpers', () => {
  it('derives connector actions from local connection state', () => {
    expect(getEngineerRecruitConnectorAction('not_authorized')).toBe('authorize')
    expect(getEngineerRecruitConnectorAction('not_connected')).toBe('connect')
    expect(getEngineerRecruitConnectorAction('not_installed')).toBe('connect')
    expect(getEngineerRecruitConnectorAction('connected')).toBeUndefined()
  })

  it('falls back to persisted MCP state when no runtime state is supplied', () => {
    expect(getEngineerRecruitConnectorStatus({ server: { id: 'mcp-1', isActive: true, isTrusted: true } })).toBe(
      'connected'
    )
    expect(getEngineerRecruitConnectorStatus({ server: { id: 'mcp-2', isActive: true, isTrusted: false } })).toBe(
      'not_authorized'
    )
    expect(getEngineerRecruitConnectorStatus({ server: { id: 'mcp-3', isActive: false, isTrusted: false } })).toBe(
      'not_connected'
    )
  })

  it('keeps user-facing labels aligned with the preparation checklist', () => {
    expect(getEngineerRecruitSkillCacheLabel('outdated')).toBe('待更新')
    expect(getEngineerRecruitSkillCacheLabel('unavailable')).toBe('不可用')
    expect(getEngineerRecruitConnectorStatusLabel('not_installed')).toBe('待招募后安装')
  })
})
