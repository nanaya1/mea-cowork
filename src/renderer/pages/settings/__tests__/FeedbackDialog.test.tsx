import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ipcRequest: vi.fn(),
  loggerError: vi.fn(),
  showDoctor: vi.fn()
}))

vi.mock('@logger', () => ({
  loggerService: { withContext: () => ({ error: mocks.loggerError }) }
}))

vi.mock('@renderer/ipc', () => ({
  ipcApi: {
    request: (...args: unknown[]) => mocks.ipcRequest(...args)
  }
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key
  })
}))

vi.mock('@renderer/components/doctor', () => ({
  DoctorPopup: { show: (...args: unknown[]) => mocks.showDoctor(...args) }
}))

import { FeedbackDialog } from '../FeedbackDialog'

function ControlledFeedbackDialog() {
  const [open, setOpen] = useState(true)
  return <FeedbackDialog open={open} onOpenChange={setOpen} settingsLayout />
}

describe('FeedbackDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('offers local export and keeps Cherry Support hidden in MEA', async () => {
    render(<ControlledFeedbackDialog />)
    expect(screen.queryByRole('button', { name: /settings.about.feedback.agent.title/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /settings.doctor.panels.export/ }))
    await waitFor(() => expect(mocks.showDoctor).toHaveBeenCalledWith({ initialPanel: 'export' }))
    expect(mocks.ipcRequest).not.toHaveBeenCalled()
  })

  it('closes before opening the local export panel', async () => {
    render(<ControlledFeedbackDialog />)
    fireEvent.click(screen.getByRole('button', { name: /settings.doctor.panels.export/ }))

    await waitFor(() => expect(mocks.showDoctor).toHaveBeenCalledWith({ initialPanel: 'export' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
