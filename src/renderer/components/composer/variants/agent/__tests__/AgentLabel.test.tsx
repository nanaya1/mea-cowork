import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AgentLabel } from '../AgentLabel'

describe('AgentLabel', () => {
  it('shows the product name for the stock built-in assistant without changing its stored name', () => {
    const agent = { name: 'MEA Cowork', configuration: { builtin_role: 'assistant' as const } }
    render(<AgentLabel agent={agent} />)

    expect(screen.getByText('智能体集成开发环境')).toBeInTheDocument()
    expect(agent.name).toBe('MEA Cowork')
  })

  it.each([
    { name: '自定义助手', configuration: { builtin_role: 'assistant' as const } },
    { name: 'MEA Cowork', configuration: {} },
    { name: 'MEA Cowork', configuration: { builtin_role: 'support' as const } }
  ])('preserves other agent names for %o', (agent) => {
    render(<AgentLabel agent={agent} />)

    expect(screen.getByText(agent.name)).toBeInTheDocument()
  })

  it('falls back to the default agent avatar when stored avatar is blank', () => {
    render(<AgentLabel agent={{ name: 'Blank avatar agent', configuration: { avatar: '   ' } }} />)

    expect(screen.getByText('Blank avatar agent')).toBeInTheDocument()
    expect(screen.getAllByText('🤖').length).toBeGreaterThan(0)
  })
})
