import { createHash } from 'node:crypto'

import { isDev } from '@main/core/platform'
import type {
  EngineerCard,
  EngineerDetail,
  EngineerListQuery,
  EngineerListResponse,
  EngineerLocalProfile,
  EngineerRecruitResult,
  EngineerSnapshot,
  EngineerVersionCheckResponse,
  EngineerVersionIdentity
} from '@shared/data/types/officialEngineer'

/** Enable with `MEA_ENGINEER_MOCK=1` in a development process only. */
export const OFFICIAL_ENGINEER_MOCK_ENV = 'MEA_ENGINEER_MOCK'

export function isOfficialEngineerMockEnabled(): boolean {
  return isDev && process.env[OFFICIAL_ENGINEER_MOCK_ENV] === '1'
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const fileCode = (value: string) => hash(value).slice(0, 32)

type MockEngineerRecord = {
  base: EngineerSnapshot
  latest: EngineerSnapshot
}

const records: MockEngineerRecord[] = [
  {
    base: {
      id: 9101,
      version: '1.0.0',
      contentHash: hash('machining-quality-1.0.0'),
      name: '机加质量工程师',
      description: '围绕来料、过程和终检数据，快速定位机加质量异常并输出可复核的改善建议。',
      avatarKey: 'quality',
      iconFileCode: fileCode('mock-quality-icon'),
      recruitCount: 128,
      publishedAt: '2026-12-20T08:00:00Z',
      categories: [{ code: 'quality', name: '质量管理' }],
      tags: [{ code: 'machining', name: '机加工' }],
      guideQuestions: ['分析这批次的尺寸异常', '生成一份质量改善清单'],
      changeNote: '首个联调版本',
      skills: [
        {
          id: 9201,
          slug: 'mock-quality-analysis',
          name: 'quality-analysis',
          displayName: '质量异常分析',
          description: '按质量数据和检验记录定位异常。',
          iconFileCode: fileCode('mock-quality-skill'),
          status: 'active',
          enabled: 1,
          version: '1.0.0',
          contentHash: hash('mock-quality-skill-1.0.0'),
          packageFileCode: fileCode('mock-quality-package'),
          author: 'MEA Mock',
          updateTime: '2026-12-20T08:00:00Z',
          downloadCount: 38,
          categories: [{ code: 'quality', name: '质量管理' }],
          tagItems: [{ code: 'readonly', name: '只读分析' }],
          sizeBytes: 1024,
          statusReason: null,
          offlineReason: null
        }
      ],
      connectors: [
        {
          id: 9301,
          slug: 'mock-quality-data',
          name: 'quality-data',
          displayName: '质量数据查询',
          description: '查询联调环境中的质量台账和检验记录。',
          iconFileCode: fileCode('mock-quality-mcp'),
          status: 'active',
          enabled: 1,
          version: '1.0.0',
          transportType: 'sse',
          baseUrl: 'https://mock.invalid/mcp/quality',
          configJson: JSON.stringify({ headers: {} }),
          tools: [{ name: 'query_quality_records' }],
          statusReason: null,
          offlineReason: null
        },
        {
          id: 9302,
          slug: 'mock-quality-auth',
          name: 'quality-auth',
          displayName: '质量数据授权连接',
          description: '用于验收待授权状态的 Mock 连接器。',
          iconFileCode: fileCode('mock-quality-auth-mcp'),
          status: 'active',
          enabled: 1,
          version: '1.0.0',
          transportType: 'sse',
          baseUrl: 'https://mock.invalid/mcp/quality-auth',
          configJson: JSON.stringify({ headers: {} }),
          tools: [{ name: 'query_quality_authorized_records' }],
          statusReason: null,
          offlineReason: null
        },
        {
          id: 9303,
          slug: 'mock-quality-failed',
          name: 'quality-failed',
          displayName: '质量数据失败连接',
          description: '用于验收连接失败状态的 Mock 连接器。',
          iconFileCode: fileCode('mock-quality-failed-mcp'),
          status: 'active',
          enabled: 1,
          version: '1.0.0',
          transportType: 'sse',
          baseUrl: 'https://mock.invalid/mcp/quality-failed',
          configJson: JSON.stringify({ headers: {} }),
          tools: [{ name: 'query_quality_failed_records' }],
          statusReason: null,
          offlineReason: null
        },
        {
          id: 9304,
          slug: 'mock-quality-disconnected',
          name: 'quality-disconnected',
          displayName: '质量数据未连接',
          description: '用于验收未连接状态和去连接入口的 Mock 连接器。',
          iconFileCode: fileCode('mock-quality-disconnected-mcp'),
          status: 'active',
          enabled: 1,
          version: '1.0.0',
          transportType: 'sse',
          baseUrl: 'https://mock.invalid/mcp/quality-disconnected',
          configJson: JSON.stringify({ headers: {} }),
          tools: [{ name: 'query_quality_disconnected_records' }],
          statusReason: null,
          offlineReason: null
        }
      ],
      instructions: '你是机加质量工程师。请基于可追溯数据分析问题，并明确标注需要现场复核的结论。'
    },
    latest: {
      id: 9101,
      version: '1.1.0',
      contentHash: hash('machining-quality-1.1.0'),
      name: '机加质量工程师',
      description: '围绕来料、过程和终检数据，快速定位机加质量异常并输出可复核的改善建议。',
      avatarKey: 'quality',
      iconFileCode: fileCode('mock-quality-icon'),
      recruitCount: 128,
      publishedAt: '2026-12-28T08:00:00Z',
      categories: [{ code: 'quality', name: '质量管理' }],
      tags: [{ code: 'machining', name: '机加工' }],
      guideQuestions: ['分析这批次的尺寸异常', '生成一份质量改善清单', '对比本周不良率变化'],
      changeNote: '新增不良率趋势分析引导问题',
      skills: [],
      connectors: [],
      instructions: '你是机加质量工程师。请基于可追溯数据分析问题，并明确标注需要现场复核的结论。'
    }
  },
  {
    base: {
      id: 9102,
      version: '1.0.0',
      contentHash: hash('production-scheduling-1.0.0'),
      name: '车间排产工程师',
      description: '结合订单、设备和工艺约束，生成可解释的车间排产草案。',
      avatarKey: 'schedule',
      iconFileCode: fileCode('mock-schedule-icon'),
      recruitCount: 96,
      publishedAt: '2026-12-22T08:00:00Z',
      categories: [{ code: 'production', name: '生产管理' }],
      tags: [{ code: 'scheduling', name: '排产' }],
      guideQuestions: ['根据订单生成今日排产草案', '找出当前产能瓶颈'],
      changeNote: null,
      skills: [],
      connectors: [],
      instructions: '你是车间排产工程师。请说明排产假设、约束和需要人工确认的风险。'
    },
    latest: {
      id: 9102,
      version: '1.0.0',
      contentHash: hash('production-scheduling-1.0.0'),
      name: '车间排产工程师',
      description: '结合订单、设备和工艺约束，生成可解释的车间排产草案。',
      avatarKey: 'schedule',
      iconFileCode: fileCode('mock-schedule-icon'),
      recruitCount: 96,
      publishedAt: '2026-12-22T08:00:00Z',
      categories: [{ code: 'production', name: '生产管理' }],
      tags: [{ code: 'scheduling', name: '排产' }],
      guideQuestions: ['根据订单生成今日排产草案', '找出当前产能瓶颈'],
      changeNote: null,
      skills: [],
      connectors: [],
      instructions: '你是车间排产工程师。请说明排产假设、约束和需要人工确认的风险。'
    }
  },
  {
    base: {
      id: 9103,
      version: '1.0.0',
      contentHash: hash('equipment-inspection-1.0.0'),
      name: '设备点检工程师',
      description: '整理设备点检记录，识别重复故障并形成维护优先级建议。',
      avatarKey: 'equipment',
      iconFileCode: fileCode('mock-equipment-icon'),
      recruitCount: 74,
      publishedAt: '2026-12-24T08:00:00Z',
      categories: [{ code: 'maintenance', name: '设备运维' }],
      tags: [{ code: 'inspection', name: '点检' }],
      guideQuestions: ['汇总本周设备告警', '哪些设备需要优先点检？'],
      changeNote: null,
      skills: [],
      connectors: [],
      instructions: '你是设备点检工程师。请优先识别高风险重复故障，并给出可执行的点检建议。'
    },
    latest: {
      id: 9103,
      version: '1.0.0',
      contentHash: hash('equipment-inspection-1.0.0'),
      name: '设备点检工程师',
      description: '整理设备点检记录，识别重复故障并形成维护优先级建议。',
      avatarKey: 'equipment',
      iconFileCode: fileCode('mock-equipment-icon'),
      recruitCount: 74,
      publishedAt: '2026-12-24T08:00:00Z',
      categories: [{ code: 'maintenance', name: '设备运维' }],
      tags: [{ code: 'inspection', name: '点检' }],
      guideQuestions: ['汇总本周设备告警', '哪些设备需要优先点检？'],
      changeNote: null,
      skills: [],
      connectors: [],
      instructions: '你是设备点检工程师。请优先识别高风险重复故障，并给出可执行的点检建议。'
    }
  }
]

function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => clone(item)) as T
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value)) result[key] = clone(child)
    return result as T
  }
  return value
}

function findRecord(id: number): MockEngineerRecord {
  const record = records.find((item) => item.base.id === id)
  if (!record) throw new Error(`Mock 工程师不存在: ${id}`)
  return record
}

function mockSnapshot(record: MockEngineerRecord, useLatest: boolean): EngineerSnapshot {
  const snapshot = clone<EngineerSnapshot>(useLatest ? record.latest : record.base)
  if (useLatest && record.base.id === 9101) {
    snapshot.skills = record.base.skills.map((skill) => ({
      ...skill,
      version: '1.1.0',
      contentHash: hash('mock-quality-skill-1.1.0'),
      packageFileCode: fileCode('mock-quality-package-1.1.0')
    }))
    snapshot.connectors = record.base.connectors.map((connector) => ({
      ...connector,
      version: '1.1.0',
      baseUrl: connector.baseUrl?.replace(/([^/]+)$/, '$1-v11')
    }))
  }
  return snapshot
}

export function mockEngineerList(
  query: EngineerListQuery = {},
  profiles: readonly EngineerLocalProfile[] = []
): EngineerListResponse {
  const keyword = query.keyword?.trim().toLowerCase()
  let cards: EngineerCard[] = records.map(({ base, latest }) => {
    const source = profiles.some((profile) => profile.officialId === base.id) ? latest : base
    const card = clone(source) as Record<string, unknown>
    delete card.guideQuestions
    delete card.changeNote
    delete card.skills
    delete card.connectors
    delete card.instructions
    return card as EngineerCard
  })
  if (keyword) {
    cards = cards.filter((card) => `${card.name} ${card.description}`.toLowerCase().includes(keyword))
  }
  if (query.sort === 'latest') cards.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
  if (query.sort === 'hot') cards.sort((a, b) => b.recruitCount - a.recruitCount)
  const page = query.page ?? 1
  const pageSize = query.pageSize ?? 20
  return { items: cards.slice((page - 1) * pageSize, page * pageSize), total: cards.length }
}

export function mockEngineerDetail(id: number, useLatest: boolean): EngineerDetail {
  const snapshot = mockSnapshot(findRecord(id), useLatest) as Record<string, unknown>
  delete snapshot.instructions
  delete snapshot.schemaVersion
  return snapshot as EngineerDetail
}

/** Resource detail fixtures used by the engineer detail dialog in mock mode. */
export function mockEngineerSkillDetail(id: number): EngineerDetail['skills'][number] {
  const resource = records.flatMap((record) => record.base.skills).find((skill) => skill.id === id)
  if (!resource) throw new Error('Mock 技能不存在')
  return clone(resource)
}

export function mockEngineerConnectorDetail(id: number): EngineerDetail['connectors'][number] {
  const resource = records.flatMap((record) => record.base.connectors).find((connector) => connector.id === id)
  if (!resource) throw new Error('Mock 连接器不存在')
  return clone(resource)
}

export function mockEngineerRecruit(id: number, version: string, contentHash?: string): EngineerRecruitResult {
  const snapshot = clone(findRecord(id).base)
  if (
    snapshot.version !== version ||
    (contentHash && snapshot.contentHash?.toLowerCase() !== contentHash.toLowerCase())
  ) {
    throw new Error('Mock 工程师版本已变化，请刷新后重试')
  }
  return { snapshot, contentHash: snapshot.contentHash! }
}

export function mockEngineerVersionCheck(versions: EngineerVersionIdentity[]): EngineerVersionCheckResponse {
  return {
    items: versions.map((identity) => {
      const record = findRecord(identity.id)
      const latest = record.latest
      const updateAvailable = latest.version !== identity.version || latest.contentHash !== identity.contentHash
      return {
        id: identity.id,
        version: identity.version,
        contentHash: identity.contentHash,
        marketStatus: 'published',
        latestVersion: latest.version,
        updateAvailable,
        canRun: true,
        blockedBy: [],
        recruitCount: latest.recruitCount
      }
    })
  }
}

export function mockEngineerUpdate(
  id: number,
  command: { targetVersion: string; targetContentHash: string }
): EngineerRecruitResult {
  const latest = mockSnapshot(findRecord(id), true)
  if (latest.version !== command.targetVersion || latest.contentHash !== command.targetContentHash) {
    throw new Error('Mock 工程师目标版本无效，请刷新后重试')
  }
  return { snapshot: latest, contentHash: latest.contentHash }
}

export function mockEngineerSnapshotForLocal(snapshot: EngineerSnapshot): EngineerSnapshot {
  // Mock resources remain visible in the catalog but do not create fake files or
  // credentials on the local machine. The local Agent therefore gets the same
  // identity and prompt with no executable Skill/MCP dependency.
  return { ...clone(snapshot), skills: [], connectors: [] }
}
