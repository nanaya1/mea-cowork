import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ProviderSpecificSettings from '@renderer/pages/settings/ProviderSettings/ProviderSpecific/ProviderSpecificSettings'

const useProviderMock = vi.fn()
const useProviderMetaMock = vi.fn()
const providerOauthModuleLoadedMock = vi.fn()

vi.mock('@renderer/hooks/useProvider', () => ({
  useProvider: (...args: any[]) => useProviderMock(...args)
}))

vi.mock('../../hooks/providerSetting/useProviderMeta', () => ({
  useProviderMeta: (...args: any[]) => useProviderMetaMock(...args)
}))

vi.mock('@shared/utils/provider', () => ({
  hasApiKeys: (provider: any) => provider.apiKeys?.some((key: any) => key.isEnabled),
  isAwsBedrockProvider: (provider: any) => provider?.authType === 'iam-aws' || provider?.authType === 'api-key-aws',
  isVertexProvider: (provider: any) => provider?.authType === 'iam-gcp',
  matchesPreset: (provider: any, presetId: string) =>
    provider?.id === presetId || provider?.presetProviderId === presetId
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/ProviderOauth', () => {
  providerOauthModuleLoadedMock()
  return {
    default: ({ providerId }: any) => <div>{`provider-oauth-${providerId}`}</div>
  }
})

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/XuelangAccountSettings', () => ({
  default: ({ providerId }: any) => <div>{`xuelang-account-${providerId}`}</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/DmxapiSettings', () => ({
  default: ({ providerId }: any) => <div>{`dmxapi-settings-${providerId}`}</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/OvmsSettings', () => ({
  default: () => <div>ovms-settings</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/LmStudioSettings', () => ({
  default: ({ providerId }: any) => <div>{`lmstudio-settings-${providerId}`}</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/GpuStackSettings', () => ({
  default: ({ providerId }: any) => <div>{`gpustack-settings-${providerId}`}</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/GithubCopilotSettings', () => ({
  default: ({ providerId }: any) => <div>{`copilot-settings-${providerId}`}</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/AwsBedrockSettings', () => ({
  default: ({ providerId }: any) => <div>{`aws-bedrock-settings-${providerId}`}</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/VertexAiSettings', () => ({
  default: ({ providerId }: any) => <div>{`vertexai-settings-${providerId}`}</div>
}))

vi.mock('@renderer/pages/settings/ProviderSettings/ProviderSpecific/DoubaoSetupGuide', () => ({
  default: ({ providerId }: any) => <div>{`doubao-setup-guide-${providerId}`}</div>
}))

describe('ProviderSpecificSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useProviderMetaMock.mockReturnValue({
      isCherryIN: false,
      isDmxapi: false
    })
  })

  it('does not load a provider-specific panel when its registry entry does not match', () => {
    useProviderMock.mockReturnValue({
      provider: { id: 'openai', name: 'openai', isEnabled: true }
    })

    render(<ProviderSpecificSettings providerId="openai" placement="beforeAuth" />)

    expect(providerOauthModuleLoadedMock).not.toHaveBeenCalled()
  })

  it('renders matching beforeAuth blocks', async () => {
    useProviderMock.mockReturnValue({
      provider: { id: 'tokendance', name: 'tokendance', isEnabled: true, apiKeys: [{ isEnabled: true }] }
    })

    render(<ProviderSpecificSettings providerId="tokendance" placement="beforeAuth" />)

    expect(await screen.findByText('provider-oauth-tokendance')).toBeInTheDocument()
    expect(providerOauthModuleLoadedMock).toHaveBeenCalledOnce()
  })

  it.each([
    {
      providerId: 'dmxapi',
      placement: 'beforeAuth' as const,
      meta: { isCherryIN: false, isDmxapi: true },
      expectedText: 'dmxapi-settings-dmxapi'
    },
    {
      providerId: 'doubao',
      placement: 'beforeAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'doubao-setup-guide-doubao'
    },
    {
      providerId: 'ovms',
      placement: 'beforeAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'ovms-settings'
    },
    {
      providerId: 'lmstudio',
      placement: 'afterAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'lmstudio-settings-lmstudio'
    },
    {
      providerId: 'gpustack',
      placement: 'afterAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'gpustack-settings-gpustack'
    },
    {
      providerId: 'copilot',
      placement: 'afterAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'copilot-settings-copilot'
    },
    {
      providerId: 'aws-bedrock',
      placement: 'afterAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'aws-bedrock-settings-aws-bedrock',
      authType: 'iam-aws'
    },
    {
      providerId: 'aws-bedrock',
      placement: 'afterAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'aws-bedrock-settings-aws-bedrock',
      authType: 'api-key-aws'
    },
    {
      providerId: 'vertexai',
      placement: 'afterAuth' as const,
      meta: { isCherryIN: false, isDmxapi: false },
      expectedText: 'vertexai-settings-vertexai',
      authType: 'iam-gcp'
    }
  ])(
    'renders the expected provider-specific block for $providerId',
    async ({ providerId, placement, meta, expectedText, authType }: any) => {
      useProviderMock.mockReturnValue({
        provider: { id: providerId, name: providerId, isEnabled: true, ...(authType ? { authType } : {}) }
      })
      useProviderMetaMock.mockReturnValue(meta)
      render(<ProviderSpecificSettings providerId={providerId} placement={placement} />)

      expect(await screen.findByText(expectedText)).toBeInTheDocument()
    }
  )

  it('does not render the retired CherryIN panel', () => {
    useProviderMock.mockReturnValue({ provider: { id: 'cherryin', isEnabled: true } })
    const { container } = render(<ProviderSpecificSettings providerId="cherryin" placement="beforeAuth" />)
    expect(container).toBeEmptyDOMElement()
  })
  it('renders the xuelang gateway OAuth card for the system provider', async () => {
    useProviderMock.mockReturnValue({
      provider: { id: 'xuelang', name: '雪浪工匠', isEnabled: true }
    })
    useProviderMetaMock.mockReturnValue({ isCherryIN: false, isDmxapi: false })

    render(<ProviderSpecificSettings providerId="xuelang" placement="beforeAuth" />)

    // Gated on the exact system id, not matchesPreset — so the shared
    // XuelangOauth panel renders for the system xuelang provider.
    expect(await screen.findByText('xuelang-account-xuelang')).toBeInTheDocument()
  })

  it('does not render the xuelang OAuth card for a copied provider', () => {
    useProviderMock.mockReturnValue({
      provider: { id: 'copied-xuelang', name: '雪浪工匠 (副本)', presetProviderId: 'xuelang', isEnabled: true }
    })
    useProviderMetaMock.mockReturnValue({ isCherryIN: false, isDmxapi: false })

    const { container } = render(<ProviderSpecificSettings providerId="copied-xuelang" placement="beforeAuth" />)

    // Copied xuelang keeps only manual API keys — the gateway OAuth entry must
    // stay closed, so the copied provider must not get the xuelang card.
    expect(container.textContent).not.toContain('xuelang-account-copied-xuelang')
  })

  it('does not render a provider-specific promotion for AMD GPU Cloud', () => {
    useProviderMock.mockReturnValue({
      provider: { id: 'radeon-cloud', name: 'AMD GPU Cloud', isEnabled: true }
    })
    useProviderMetaMock.mockReturnValue({ isCherryIN: false, isDmxapi: false })

    const { container } = render(<ProviderSpecificSettings providerId="radeon-cloud" placement="beforeAuth" />)

    expect(container).toBeEmptyDOMElement()
  })
})
