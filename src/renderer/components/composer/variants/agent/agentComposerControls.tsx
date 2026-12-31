import React, { useCallback } from 'react'

import { ConversationTopBarPortal } from '@renderer/components/chat/shell/ConversationTopBarPortal'
import type ComposerSurface from '@renderer/components/composer/ComposerSurface'
import { ComposerPanelSymbol } from '@renderer/components/composer/quickPanel'

import {
  COMPOSER_TOOLBAR_CLASS,
  ComposerBelowControls,
  ComposerToolbarControls,
  ComposerToolMenuControls
} from '../shared/ComposerControlScaffolding'
import { AgentConversationControls, type AgentConversationControlsProps } from './AgentConversationControls'

type AgentComposerControlProps = Omit<
  AgentConversationControlsProps,
  'side' | 'iconOnly' | 'onAgentDialogCloseAutoFocus'
> & {
  topBarPortalAvailable: boolean
  topBarPortalIconOnly: boolean
  toolShortcutsBeforeContextControls?: boolean
  hideSkillsAndMcpToolbar?: boolean
  hideSkillsToolbar?: boolean
  leadingControl?: AgentComposerLeadingControl
  renderQuickPanelShortcuts?: (args: {
    inputAdapter?: AgentComposerInputAdapter
    unifiedPanelControl?: AgentComposerUnifiedPanelControl
    onlyPinnedIds?: readonly string[]
    hiddenPinnedIds?: readonly string[]
    showPinnedLabels?: boolean
    labeledPinnedIds?: readonly string[]
  }) => React.ReactNode
}
type ComposerSurfaceProps = React.ComponentProps<typeof ComposerSurface>
type AgentComposerControlSlots = Pick<
  ComposerSurfaceProps,
  'renderLeftControls' | 'renderBelowControls' | 'renderCompactControls'
>
export type AgentComposerControlsRenderer = (props: AgentComposerControlProps) => AgentComposerControlSlots

export type AgentComposerInputAdapter = Parameters<NonNullable<ComposerSurfaceProps['renderLeftControls']>>[0]
export type AgentComposerUnifiedPanelControl = Parameters<NonNullable<ComposerSurfaceProps['renderLeftControls']>>[1]
export type AgentComposerLeadingControl =
  | React.ReactNode
  | ((args: {
      inputAdapter?: AgentComposerInputAdapter
      unifiedPanelControl?: AgentComposerUnifiedPanelControl
    }) => React.ReactNode)

const renderLeadingControl = (
  leadingControl: AgentComposerLeadingControl | undefined,
  inputAdapter?: AgentComposerInputAdapter,
  unifiedPanelControl?: AgentComposerUnifiedPanelControl
) => (typeof leadingControl === 'function' ? leadingControl({ inputAdapter, unifiedPanelControl }) : leadingControl)

const restoreAgentComposerInputFocus = (inputAdapter: AgentComposerInputAdapter) => {
  window.requestAnimationFrame(() => inputAdapter?.focus())
}

const AgentConversationControlsWithAutoFocus = ({
  inputAdapter,
  ...props
}: AgentConversationControlsProps & { inputAdapter: AgentComposerInputAdapter }) => {
  const onAgentDialogCloseAutoFocus = useCallback(() => restoreAgentComposerInputFocus(inputAdapter), [inputAdapter])

  return <AgentConversationControls {...props} onAgentDialogCloseAutoFocus={onAgentDialogCloseAutoFocus} />
}

const renderAgentComposerContextControls = (
  props: AgentComposerControlProps,
  inputAdapter: AgentComposerInputAdapter,
  { side, iconOnly }: { side: 'top' | 'bottom'; iconOnly: boolean }
) => {
  const resolvedSide = props.topBarPortalAvailable ? 'bottom' : side
  const resolvedIconOnly = props.topBarPortalAvailable ? props.topBarPortalIconOnly : iconOnly
  const controls = (
    <AgentConversationControlsWithAutoFocus
      {...props}
      side={resolvedSide}
      iconOnly={resolvedIconOnly}
      inputAdapter={inputAdapter}
    />
  )

  return props.topBarPortalAvailable ? <ConversationTopBarPortal>{controls}</ConversationTopBarPortal> : controls
}

export const renderAgentToolbarControls: AgentComposerControlsRenderer = (props) => {
  return {
    renderLeftControls: (inputAdapter, unifiedPanelControl) => {
      const quickPanelShortcuts = props.renderQuickPanelShortcuts?.({ inputAdapter, unifiedPanelControl })

      return (
        <ComposerToolbarControls
          inputAdapter={inputAdapter}
          leading={
            <>
              {renderLeadingControl(props.leadingControl, inputAdapter, unifiedPanelControl)}
              {quickPanelShortcuts}
            </>
          }
          unifiedPanelControl={unifiedPanelControl}
          showToolMenu={!props.leadingControl}
          renderContextControls={({ side, iconOnly }) =>
            renderAgentComposerContextControls(props, inputAdapter, { side, iconOnly })
          }
        />
      )
    },
    renderCompactControls: (inputAdapter, unifiedPanelControl) => (
      <>
        {props.topBarPortalAvailable
          ? renderAgentComposerContextControls(props, inputAdapter, {
              side: 'bottom',
              iconOnly: props.topBarPortalIconOnly
            })
          : null}
        {props.renderQuickPanelShortcuts?.({ inputAdapter, unifiedPanelControl })}
      </>
    )
  }
}

export const renderAgentInputControls: AgentComposerControlsRenderer = (props) => {
  return {
    renderLeftControls: (inputAdapter, unifiedPanelControl) => (
      <ComposerToolbarControls
        inputAdapter={inputAdapter}
        leading={
          <>
            {renderLeadingControl(props.leadingControl, inputAdapter, unifiedPanelControl)}
            {/* MEA:new-task-composer-layout 任务会话的权限按钮展示当前模式名称（MEA:permission-mode-label） */}
            {props.renderQuickPanelShortcuts?.({
              inputAdapter,
              unifiedPanelControl,
              labeledPinnedIds: ['permission-mode'],
              hiddenPinnedIds: props.hideSkillsAndMcpToolbar
                ? ['permission-mode', 'skills', 'agent-skills', ComposerPanelSymbol.McpStatus]
                : props.hideSkillsToolbar
                  ? ['skills', 'agent-skills']
                  : undefined
            })}
          </>
        }
        unifiedPanelControl={unifiedPanelControl}
        showToolMenu={!props.leadingControl}
        renderContextControls={() => null}
      />
    ),
    renderCompactControls: (inputAdapter, unifiedPanelControl) =>
      props.renderQuickPanelShortcuts?.({
        inputAdapter,
        unifiedPanelControl,
        labeledPinnedIds: ['permission-mode'],
        hiddenPinnedIds: props.hideSkillsAndMcpToolbar
          ? ['permission-mode', 'skills', 'agent-skills', ComposerPanelSymbol.McpStatus]
          : props.hideSkillsToolbar
            ? ['skills', 'agent-skills']
            : undefined
      })
  }
}

export const renderAgentHomeControls: AgentComposerControlsRenderer = (props) => {
  return {
    renderLeftControls: (inputAdapter, unifiedPanelControl) => {
      const quickPanelShortcuts = props.renderQuickPanelShortcuts?.({
        inputAdapter,
        unifiedPanelControl,
        hiddenPinnedIds: props.hideSkillsAndMcpToolbar
            ? ['permission-mode', 'skills', 'agent-skills', ComposerPanelSymbol.McpStatus]
            : props.hideSkillsToolbar
              ? ['skills', 'agent-skills']
            : props.toolShortcutsBeforeContextControls
              ? ['permission-mode']
              : undefined
      })

      return (
        <>
          {props.topBarPortalAvailable
            ? renderAgentComposerContextControls(props, inputAdapter, {
                side: 'bottom',
                iconOnly: false
              })
            : null}
          <div className={COMPOSER_TOOLBAR_CLASS}>
            {quickPanelShortcuts}
            <ComposerToolMenuControls
              inputAdapter={inputAdapter}
              unifiedPanelControl={unifiedPanelControl}
              showToolMenu={!props.leadingControl}
            />
            {renderLeadingControl(props.leadingControl, inputAdapter, unifiedPanelControl)}
          </div>
        </>
      )
    },
    renderBelowControls: props.topBarPortalAvailable
      ? undefined
      : (inputAdapter, unifiedPanelControl) => (
          <ComposerBelowControls
            renderContextControls={({ side, iconOnly }) => (
              <>
                {props.toolShortcutsBeforeContextControls
                  ? props.renderQuickPanelShortcuts?.({
                      inputAdapter,
                      unifiedPanelControl,
                      onlyPinnedIds: ['permission-mode'],
                      showPinnedLabels: true
                    })
                  : null}
                {renderAgentComposerContextControls(props, inputAdapter, { side, iconOnly })}
              </>
            )}
          />
        )
  }
}
