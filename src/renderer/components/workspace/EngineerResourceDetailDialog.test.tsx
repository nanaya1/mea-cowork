// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) =>
      options?.defaultValue ??
      {
        'common.close': '关闭',
        'workspace.resources.engineerConnectorDetailTitle': '连接器详情',
        'workspace.resources.engineerConnectNow': '连接并继续',
        'workspace.resources.engineerConnectorAuthorizing': '授权中…',
        'workspace.resources.engineerGoConnect': '去连接',
        'workspace.resources.engineerConnectorStatusDisconnected': '未连接',
        'workspace.resources.engineerConnectorAuthorization': '账号授权',
        'workspace.resources.engineerConnectorAuthorizedMember': '当前账号',
        'workspace.resources.engineerConnectorCapabilities': '可用操作',
        'workspace.resources.engineerNoAssets': '暂无绑定资源',
        'workspace.resources.engineerResourceSource': '来源',
        'workspace.resources.engineerResourceType': '类型',
        'workspace.resources.engineerOfficialLocal': '本地工程师',
        'workspace.resources.engineerLocal': '本地工程师',
        'workspace.resources.engineerConnectorDetailHint': '完成连接后即可使用。'
      }[key] ??
      key
  })
}))

vi.mock('@cherrystudio/ui', () => ({
  Badge: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
  Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h1>{children}</h1>
}))

vi.mock('@renderer/components/resourceCatalog/CatalogCard', () => ({
  CatalogAvatar: ({ name }: { name: string }) => <span>{name}</span>
}))
vi.mock('@renderer/components/resourceCatalog/catalog', () => ({
  SkillCatalogDetailDialog: () => null
}))
vi.mock('@renderer/components/resourceCatalog/CatalogDetailDialog', () => ({
  CatalogDetailDialog: () => null
}))
vi.mock('@renderer/data/hooks/useCache', () => ({ useSharedCacheValue: () => undefined }))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: vi.fn() } }))

import { EngineerResourceDetailDialog } from './EngineerResourceDetailDialog'

describe('EngineerResourceDetailDialog connector action', () => {
  it('navigates with the local server id before closing the detail dialog', async () => {
    const user = userEvent.setup()
    const events: string[] = []
    const server = {
      id: 'marketplace-server',
      name: '工程图纸检索与气泡图',
      type: 'streamableHttp',
      isActive: false,
      isTrusted: false,
      shouldConfig: false,
      description: '',
      disabledAutoApproveTools: []
    } as any

    render(
      <EngineerResourceDetailDialog
        target={{ kind: 'connector', source: 'local', resource: server }}
        onOpenConnectorSettings={(serverId) => {
          events.push(`navigate:${serverId}`)
        }}
        onOpenChange={(open) => {
          if (!open) events.push('close')
        }}
      />
    )

    await user.click(screen.getByRole('button', { name: /授权并连接|连接并继续/ }))

    expect(events).toEqual(['navigate:marketplace-server', 'close'])
  })
  it('uses the direct connector action when a local server is available', async () => {
    const user = userEvent.setup()
    const connected: string[] = []
    const server = {
      id: 'local-server',
      name: '工程图纸检索与气泡图',
      type: 'streamableHttp',
      isActive: false,
      isTrusted: false,
      shouldConfig: false,
      description: '',
      disabledAutoApproveTools: []
    } as any

    render(
      <EngineerResourceDetailDialog
        target={{ kind: 'connector', source: 'local', resource: server }}
        onConnectConnector={(value) => connected.push(value.id)}
        onOpenChange={() => undefined}
      />
    )

    await user.click(screen.getByRole('button', { name: /授权并连接|连接并继续/ }))

    expect(connected).toEqual(['local-server'])
  })

  it('disables the primary action while browser authorization is pending', async () => {
    const user = userEvent.setup()
    const connected: string[] = []
    const server = {
      id: 'pending-server',
      name: '工程图纸检索与气泡图',
      type: 'streamableHttp',
      isActive: true,
      isTrusted: false,
      shouldConfig: false,
      description: '',
      disabledAutoApproveTools: []
    } as any

    render(
      <EngineerResourceDetailDialog
        target={{ kind: 'connector', source: 'local', resource: server }}
        mcpRuntimeStatuses={{
          'pending-server': { state: 'connecting', authorizing: true, lastCheckedAt: 1 } as any
        }}
        onConnectConnector={(value) => connected.push(value.id)}
        onOpenChange={vi.fn()}
      />
    )

    const primary = screen.getByRole('button', { name: '授权中…' })
    expect(primary).toBeDisabled()
    await user.click(primary)
    expect(connected).toEqual([])
  })
})
