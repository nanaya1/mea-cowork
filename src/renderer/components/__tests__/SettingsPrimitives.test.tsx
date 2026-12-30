import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  SettingDivider,
  SettingGroup,
  SettingRow,
  SettingRowTitle,
  SettingTitle
} from '@renderer/components/SettingsPrimitives'

describe('SettingGroup card styling', () => {
  it('keeps the section title and rows inside the bordered card while dropping the leading divider', () => {
    const { container } = render(
      <SettingGroup>
        <SettingTitle>Notification Center</SettingTitle>
        <SettingDivider />
        <SettingRow>
          <SettingRowTitle>System</SettingRowTitle>
        </SettingRow>
        <SettingDivider />
        <SettingRow>
          <SettingRowTitle>Usage</SettingRowTitle>
        </SettingRow>
      </SettingGroup>
    )

    const section = container.querySelector('section')
    expect(section).not.toBeNull()

    const card = section!
    expect(card).toHaveClass('border')
    expect(card.contains(screen.getByText('Notification Center'))).toBe(true)
    expect(card.contains(screen.getByText('System'))).toBe(true)
    expect(card.contains(screen.getByText('Usage'))).toBe(true)
    expect(card.querySelectorAll('[role="separator"]')).toHaveLength(1)
  })

  it('keeps a leading SettingTitle in the bordered card when wrapped in a Fragment', () => {
    const { container } = render(
      <SettingGroup>
        <>
          <SettingTitle>Default Model</SettingTitle>
          <SettingDivider />
        </>
        <SettingRow>
          <SettingRowTitle>Assistant Model</SettingRowTitle>
        </SettingRow>
      </SettingGroup>
    )

    const section = container.querySelector('section')
    expect(section).not.toBeNull()

    const card = section!
    expect(card).toHaveClass('border')
    expect(card.contains(screen.getByText('Default Model'))).toBe(true)
    expect(card.contains(screen.getByText('Assistant Model'))).toBe(true)
    expect(card.querySelectorAll('[role="separator"]')).toHaveLength(0)
  })

  it('renders a plain card without external header wrapper when no leading SettingTitle exists', () => {
    const { container } = render(
      <SettingGroup>
        <SettingRow>
          <SettingRowTitle>Enable Feature</SettingRowTitle>
        </SettingRow>
      </SettingGroup>
    )

    expect(container.querySelector('section')).toBeNull()
    expect(screen.getByText('Enable Feature')).toBeInTheDocument()
  })

  it('does not lift SettingTitle when variant is plain', () => {
    const { container } = render(
      <SettingGroup variant="plain">
        <SettingTitle>Inline Section</SettingTitle>
        <SettingDivider />
        <SettingRow>
          <SettingRowTitle>Item</SettingRowTitle>
        </SettingRow>
      </SettingGroup>
    )

    expect(container.querySelector('section')).toBeNull()
    expect(container.querySelectorAll('[role="separator"]')).toHaveLength(1)
  })
})
