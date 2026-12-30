import { describe, expect, it } from 'vitest'

import {
  normalizeEngineerGuideQuestions,
  validateEngineerGuideQuestions
} from '@renderer/components/workspace/EngineerLocalFormDialog'

describe('EngineerLocalFormDialog guide questions', () => {
  it('trims and removes blank questions before saving', () => {
    expect(normalizeEngineerGuideQuestions(['  检查尺寸  ', '', '生成报告'])).toEqual(['检查尺寸', '生成报告'])
  })

  it('requires one to three unique questions of at most 30 characters', () => {
    expect(validateEngineerGuideQuestions([''])).toContain('至少填写')
    expect(validateEngineerGuideQuestions(['a', 'a'])).toContain('不能重复')
    expect(validateEngineerGuideQuestions(['a'.repeat(31)])).toContain('不能超过')
    expect(validateEngineerGuideQuestions(['a', ' b ', 'c'])).toBeNull()
  })
})
