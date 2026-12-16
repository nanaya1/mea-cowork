import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ProfileSettings } from '../ProfileSettings'

vi.unmock('@cherrystudio/ui')

const request = vi.hoisted(() => vi.fn())
vi.mock('@renderer/ipc', () => ({ ipcApi: { request } }))
const usePersonalAccountDetails = vi.hoisted(() => vi.fn())
const useSWR = vi.hoisted(() => vi.fn())
vi.mock('swr', () => ({ default: useSWR }))
vi.mock('@renderer/hooks/usePersonalAccountDetails', () => ({ usePersonalAccountDetails }))
vi.mock('@renderer/components/app/SidebarAccountMenu', () => ({ SidebarAccountMenu: () => null }))

vi.mock('@renderer/components/UserProfileEditor', () => ({
  UserProfileEditor: ({ showNameEditor }: { showNameEditor: boolean }) => (
    <>
      <button type="button" aria-label="Avatar editor" />
      {showNameEditor && <button type="button">Edit local name</button>}
    </>
  )
}))
vi.mock('../SubscriptionSettings', () => ({
  SubscriptionSettings: () => <div>Subscription and quota</div>
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

function mockSignedIn(phone: string | null = null) {
  useSWR.mockImplementation((key) => {
    if (key === 'enterprise.personal.status') return { data: { signedIn: true } }
    if (key?.[0] === 'enterprise.personal.phone') return { data: phone }
    return {}
  })
}

describe('ProfileSettings', () => {
  beforeEach(() => mockSignedIn())

  it('offers local profile editing with subscriptions hidden', () => {
    useSWR.mockReturnValue({ data: { signedIn: false } })
    usePersonalAccountDetails.mockReturnValue({ data: null })
    render(<ProfileSettings />)

    expect(screen.queryByRole('button', { name: 'settings.profile.open_management_center' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Avatar editor' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit local name' })).toBeInTheDocument()
    expect(screen.getByText('workspace.localUser')).toBeInTheDocument()
    expect(screen.queryByText('Subscription and quota')).not.toBeInTheDocument()
  })

  it('opens the management center from the signed-in profile', async () => {
    usePersonalAccountDetails.mockReturnValue({ data: { displayName: '测试用户', username: 'test-user' } })
    request.mockResolvedValueOnce(undefined)
    render(<ProfileSettings />)

    await userEvent.click(screen.getByRole('button', { name: 'settings.profile.open_management_center' }))
    expect(request).toHaveBeenCalledWith('enterprise.personal.open_management_center')
  })

  it('shows the display name and phone without the username', () => {
    mockSignedIn('13800000001')
    usePersonalAccountDetails.mockReturnValue({ data: { displayName: '测试用户', username: 'test-user' } })
    render(<ProfileSettings />)

    expect(screen.getByText('测试用户')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit local name' })).not.toBeInTheDocument()
    expect(screen.getByText('13800000001')).toBeVisible()
    expect(screen.queryByText('test-user')).not.toBeInTheDocument()
  })

  it('hides the login account and starts with an empty draft when the display name is unset', async () => {
    usePersonalAccountDetails.mockReturnValue({ data: { displayName: null, username: 'account' } })
    const user = userEvent.setup()
    render(<ProfileSettings />)

    expect(screen.getByText('settings.profile.display_name_unset')).toBeVisible()
    expect(screen.getByText('—')).toBeVisible()
    expect(screen.queryByText('settings.general.user_name.label')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'settings.profile.edit_display_name' }))

    expect(screen.getByRole('textbox', { name: 'settings.profile.display_name' })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'common.save' })).toBeDisabled()
    expect(screen.queryByText('account')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'common.cancel' }))
    expect(screen.getByText('settings.profile.display_name_unset')).toBeVisible()
  })

  it('refreshes shared account details from the saved display name', async () => {
    const mutate = vi.fn()
    usePersonalAccountDetails.mockReturnValue({ data: { displayName: 'Before', username: 'account' }, mutate })
    request.mockResolvedValueOnce({ status: 'updated', account: { displayName: 'After', username: 'account' } })
    const user = userEvent.setup()
    render(<ProfileSettings />)

    await user.click(screen.getByRole('button', { name: 'settings.profile.edit_display_name' }))
    const input = screen.getByRole('textbox', { name: 'settings.profile.display_name' })
    await user.clear(input)
    await user.type(input, '  After  ')
    await user.click(screen.getByRole('button', { name: 'common.save' }))

    expect(request).toHaveBeenCalledWith('enterprise.personal.update_display_name', { showName: 'After' })
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith({ displayName: 'After', username: 'account' }, { revalidate: false })
    )
  })

  it('offers explicit authorization for a read-only session and keeps the draft', async () => {
    const mutate = vi.fn()
    usePersonalAccountDetails.mockReturnValue({ data: { displayName: 'Before', username: 'account' }, mutate })
    request.mockResolvedValueOnce({ status: 'authorization_required' })
    const user = userEvent.setup()
    render(<ProfileSettings />)

    await user.click(screen.getByRole('button', { name: 'settings.profile.edit_display_name' }))
    const input = screen.getByRole('textbox', { name: 'settings.profile.display_name' })
    await user.clear(input)
    await user.type(input, 'Draft')
    await user.click(screen.getByRole('button', { name: 'common.save' }))

    expect(await screen.findByRole('button', { name: 'settings.profile.authorize_display_name' })).toBeVisible()
    expect(input).toHaveValue('Draft')
    expect(mutate).not.toHaveBeenCalled()
  })

  it('keeps the saved account name when the update fails', async () => {
    const mutate = vi.fn()
    usePersonalAccountDetails.mockReturnValue({ data: { displayName: 'Saved name', username: 'account' }, mutate })
    request.mockRejectedValueOnce(new Error('Offline'))
    const user = userEvent.setup()
    render(<ProfileSettings />)

    await user.click(screen.getByRole('button', { name: 'settings.profile.edit_display_name' }))
    const input = screen.getByRole('textbox', { name: 'settings.profile.display_name' })
    await user.clear(input)
    await user.type(input, 'Unsaved name')
    await user.click(screen.getByRole('button', { name: 'common.save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('common.save_failed')
    expect(mutate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'common.cancel' }))
    expect(screen.getByText('Saved name')).toBeVisible()
  })

  it('does not label a signed-in space as local when account details are unavailable', () => {
    usePersonalAccountDetails.mockReturnValue({ data: null })
    render(<ProfileSettings />)

    expect(screen.queryByText('workspace.localUser')).not.toBeInTheDocument()
    expect(screen.queryByText('settings.provider.oauth.logged_in')).not.toBeInTheDocument()
  })
})
