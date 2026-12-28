import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ThemeContext } from '@renderer/hooks/useTheme'
import i18n from '@renderer/i18n/resolver'
import { ThemeMode } from '@shared/data/preference/preferenceTypes'

import { AppearanceMenu } from '../AppearanceMenu'

vi.unmock('@cherrystudio/ui')

const onRequestClose = vi.fn()

function ThemeMenu() {
  const [theme, setTheme] = useState(ThemeMode.dark)
  return (
    <ThemeContext value={{ theme, settedTheme: theme, setTheme, toggleTheme: () => {} }}>
      <AppearanceMenu onRequestClose={onRequestClose} />
    </ThemeContext>
  )
}

beforeEach(async () => {
  onRequestClose.mockClear()
  await i18n.changeLanguage('zh-CN')
})

describe('AppearanceMenu', () => {
  it('shows the current mode', async () => {
    render(<ThemeMenu />)
    const trigger = await screen.findByRole('button', { name: '外观' })

    expect(trigger).toHaveTextContent('深色')
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
  })

  it('opens and applies the selected mode', async () => {
    const user = userEvent.setup()
    render(<ThemeMenu />)
    const trigger = await screen.findByRole('button', { name: '外观' })
    await user.click(trigger)
    await user.click(await screen.findByRole('menuitemradio', { name: '系统', checked: false }))

    await waitFor(() => expect(trigger).toHaveTextContent('系统'))
    expect(onRequestClose).toHaveBeenCalledOnce()
  })

  it('closes with Escape without changing the theme', async () => {
    const user = userEvent.setup()
    render(<ThemeMenu />)
    const trigger = await screen.findByRole('button', { name: '外观' })
    await user.click(trigger)
    await screen.findByRole('menuitemradio', { name: '深色', checked: true })
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('menuitemradio', { name: '深色' })).not.toBeInTheDocument())
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveTextContent('深色')
    expect(onRequestClose).not.toHaveBeenCalled()
  })

  it('returns focus to the trigger after Escape', async () => {
    const user = userEvent.setup()
    render(<ThemeMenu />)
    const trigger = screen.getByRole('button', { name: '外观' })
    await user.click(trigger)
    await screen.findByRole('menuitemradio', { name: '浅色' })

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menuitemradio', { name: '浅色' })).not.toBeInTheDocument())
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveTextContent('深色')
    expect(onRequestClose).not.toHaveBeenCalled()
  })
})
