import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { parseSkillMetadata } from '../markdownParser'

describe('CMES optional catalog skills', () => {
  const root = path.resolve('resources/skill-catalog/v1')
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8'))

  it.each([
    ['cmes-academic-polishing', '学术润色'],
    ['cmes-achievement-abstract', '成果摘要'],
    ['cmes-event-planning', '活动策划'],
    ['cmes-meeting-minutes', '会议纪要'],
    ['cmes-official-drafting', '公文起草'],
    ['cmes-paper-reading', '文献导读'],
    ['cmes-research-topics', '研究选题'],
    ['cmes-work-summary', '工作总结']
  ])('publishes %s for manual installation only', async (name, displayName) => {
    expect(fs.existsSync(path.resolve('resources/skills', name))).toBe(false)
    const entries = catalog.skills.filter((skill: { id: string }) => skill.id === name)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      status: 'published',
      industryScope: 'specific',
      industryCodes: [
        ['公文起草', '会议纪要', '工作总结', '活动策划'].includes(displayName) ? 'cmes-office' : 'cmes-academic'
      ],
      artifact: { type: 'directory', location: `packages/${name}` },
      translations: { 'zh-CN': { name: displayName } }
    })
    const dir = path.join(root, entries[0].artifact.location)
    const metadata = await parseSkillMetadata(dir, name, 'skills')
    expect(metadata).toMatchObject({ name, displayName, description: expect.stringMatching(/\S/) })
  })
})
