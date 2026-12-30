import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as CherryStudioUi from '@cherrystudio/ui'
import { Dialog, DialogContent, DialogTitle } from '@cherrystudio/ui'
import type { InstalledSkill } from '@shared/data/types/agent'

import { SkillCatalogPicker } from '../SkillCatalogPicker'

vi.mock('@cherrystudio/ui', async (importOriginal) => importOriginal<typeof CherryStudioUi>())

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

vi.mock('../ImportSkillDialog', () => ({
  ImportSkillDialog: () => null
}))

vi.mock('../SkillMarketplaceDialog', () => ({
  SkillMarketplaceDialog: () => null
}))

vi.mock('../SystemSkillDialog', () => ({
  SystemSkillDialog: () => null
}))

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => {}
  }
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = () => {}
  }
  HTMLElement.prototype.scrollIntoView = () => {}
})

afterEach(() => {
  cleanup()
})

function SkillPickerDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null)

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent ref={setPortalContainer} aria-describedby={undefined}>
        <DialogTitle>Edit Agent</DialogTitle>
        <div data-testid="dialog-blank-area">Blank area</div>
        <SkillCatalogPicker
          mode="edit"
          skills={[]}
          loading={false}
          selectedIds={[]}
          onSelectedIdsChange={() => {}}
          emptyLabel="No skills"
          portalContainer={portalContainer}
        />
      </DialogContent>
    </Dialog>
  )
}

describe('SkillCatalogPicker', () => {
  it('hides globally disabled skills from Agent selection and bulk enablement', async () => {
    const user = userEvent.setup()
    const onSelectedIdsChange = vi.fn()
    const enabledSkill = {
      id: 'enabled-skill',
      name: 'Enabled Skill',
      source: 'local',
      isGlobalEnabled: true
    } as InstalledSkill
    const disabledSkill = {
      id: 'disabled-skill',
      name: 'Disabled Skill',
      source: 'local',
      isGlobalEnabled: false
    } as InstalledSkill

    render(
      <SkillCatalogPicker
        mode="edit"
        skills={[enabledSkill, disabledSkill]}
        loading={false}
        selectedIds={[]}
        onSelectedIdsChange={onSelectedIdsChange}
        emptyLabel="No skills"
        portalContainer={null}
      />
    )

    expect(screen.getByText('Enabled Skill')).toBeInTheDocument()
    expect(screen.queryByText('Disabled Skill')).not.toBeInTheDocument()

    await user.click(screen.getByRole('switch', { name: 'library.config.agent.section.tools.skills_enable_all' }))
    expect(onSelectedIdsChange).toHaveBeenCalledWith(['enabled-skill'])
  })

  it('hides runtime builtins from Agent selection', () => {
    const runtimeBuiltin = {
      id: 'runtime-builtin',
      name: 'Runtime Builtin',
      folderName: 'meacowork-tool-guide',
      source: 'builtin',
      isGlobalEnabled: true
    } as InstalledSkill

    render(
      <SkillCatalogPicker
        mode="edit"
        skills={[runtimeBuiltin]}
        loading={false}
        selectedIds={[]}
        onSelectedIdsChange={() => {}}
        emptyLabel="No skills"
        portalContainer={null}
      />
    )

    expect(screen.queryByText('Runtime Builtin')).not.toBeInTheDocument()
  })

  it('uses the friendly display name in the picker', () => {
    const skill = {
      id: 'friendly-skill',
      name: 'technical-skill-name',
      displayName: '友好技能名称',
      displayNameEn: 'Friendly Skill Name',
      folderName: 'friendly-skill',
      source: 'local',
      isGlobalEnabled: true
    } as InstalledSkill

    render(
      <SkillCatalogPicker
        mode="edit"
        skills={[skill]}
        loading={false}
        selectedIds={[]}
        onSelectedIdsChange={() => {}}
        emptyLabel="No skills"
        portalContainer={null}
      />
    )

    expect(screen.getByRole('switch', { name: '友好技能名称' })).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'technical-skill-name' })).not.toBeInTheDocument()
  })

  it('allows a regular builtin to be explicitly selected', async () => {
    const user = userEvent.setup()
    const onSelectedIdsChange = vi.fn()
    const builtinSkill = {
      id: 'builtin',
      name: 'Builtin Skill',
      folderName: 'builtin-skill',
      source: 'builtin',
      isGlobalEnabled: true,
      isEnabled: false
    } as InstalledSkill

    render(
      <SkillCatalogPicker
        mode="edit"
        skills={[builtinSkill]}
        loading={false}
        selectedIds={[]}
        onSelectedIdsChange={onSelectedIdsChange}
        emptyLabel="No skills"
        portalContainer={null}
      />
    )

    const toggle = screen.getByRole('switch', { name: 'Builtin Skill' })
    expect(toggle).not.toBeChecked()
    expect(toggle).toBeEnabled()
    await user.click(toggle)
    expect(onSelectedIdsChange).toHaveBeenCalledWith(['builtin'])
  })

  it('allows a saved builtin opt-out to be restored with the keyboard', async () => {
    const user = userEvent.setup()
    const builtinSkill = {
      id: 'builtin',
      name: 'Builtin Skill',
      source: 'builtin',
      isGlobalEnabled: true,
      isEnabled: false
    } as InstalledSkill

    function ExistingAgentSkills() {
      const [selectedIds, setSelectedIds] = useState<string[]>([])
      return (
        <SkillCatalogPicker
          mode="edit"
          skills={[builtinSkill]}
          loading={false}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          emptyLabel="No skills"
          portalContainer={null}
        />
      )
    }

    render(<ExistingAgentSkills />)
    const toggle = screen.getByRole('switch', { name: 'Builtin Skill' })
    expect(toggle).not.toBeChecked()
    expect(toggle).toBeEnabled()
    await user.tab()
    await user.tab()
    await user.tab()
    await user.tab()
    expect(toggle).toHaveFocus()
    await user.keyboard(' ')

    expect(toggle).toBeChecked()
    expect(toggle).toBeEnabled()
    await user.keyboard(' ')
    expect(toggle).not.toBeChecked()
  })

  it('preserves selected globally disabled skills when toggling all visible skills', async () => {
    const user = userEvent.setup()
    const onSelectedIdsChange = vi.fn()
    const enabledSkill = {
      id: 'enabled-skill',
      name: 'Enabled Skill',
      source: 'local',
      isGlobalEnabled: true
    } as InstalledSkill
    const disabledSkill = {
      id: 'disabled-skill',
      name: 'Disabled Skill',
      source: 'local',
      isGlobalEnabled: false
    } as InstalledSkill

    function StatefulPicker() {
      const [selectedIds, setSelectedIds] = useState(['enabled-skill', 'disabled-skill'])

      return (
        <SkillCatalogPicker
          mode="edit"
          skills={[enabledSkill, disabledSkill]}
          loading={false}
          selectedIds={selectedIds}
          onSelectedIdsChange={(ids) => {
            onSelectedIdsChange(ids)
            setSelectedIds(ids)
          }}
          emptyLabel="No skills"
          portalContainer={null}
        />
      )
    }

    render(<StatefulPicker />)

    const bulkToggle = screen.getByRole('switch', {
      name: 'library.config.agent.section.tools.skills_enable_all'
    })
    await user.click(bulkToggle)
    expect(onSelectedIdsChange).toHaveBeenLastCalledWith(['disabled-skill'])

    await user.click(bulkToggle)
    expect(onSelectedIdsChange).toHaveBeenLastCalledWith(['disabled-skill', 'enabled-skill'])
  })

  it('clears globally disabled draft selections when toggling all skills off during Agent creation', async () => {
    const user = userEvent.setup()
    const onSelectedIdsChange = vi.fn()
    const enabledSkill = {
      id: 'enabled-skill',
      name: 'Enabled Skill',
      source: 'local',
      isGlobalEnabled: true
    } as InstalledSkill
    const disabledSkill = {
      id: 'disabled-skill',
      name: 'Disabled Skill',
      source: 'local',
      isGlobalEnabled: false
    } as InstalledSkill

    render(
      <SkillCatalogPicker
        mode="create"
        skills={[enabledSkill, disabledSkill]}
        loading={false}
        selectedIds={['enabled-skill', 'disabled-skill']}
        onSelectedIdsChange={onSelectedIdsChange}
        emptyLabel="No skills"
        portalContainer={null}
      />
    )

    await user.click(screen.getByRole('switch', { name: 'library.config.agent.section.tools.skills_enable_all' }))

    expect(onSelectedIdsChange).toHaveBeenCalledWith([])
  })

  it('dismisses the add menu without closing its parent dialog', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    render(<SkillPickerDialog onOpenChange={onOpenChange} />)

    await user.click(screen.getByRole('button', { name: 'library.skill_add.add' }))
    expect(screen.getByRole('menuitem', { name: 'library.skill_add.online_search' })).toBeInTheDocument()

    await user.click(screen.getByTestId('dialog-blank-area'))

    expect(screen.queryByRole('menuitem', { name: 'library.skill_add.online_search' })).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})
