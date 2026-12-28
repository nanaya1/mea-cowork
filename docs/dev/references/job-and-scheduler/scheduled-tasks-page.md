---
description: Scheduled tasks page navigation, conversation selection, pagination, and upgrade behavior
sources:
  - src/renderer/pages/agents/ScheduledTasksPage.tsx
  - src/renderer/pages/agents/AgentChat.tsx
  - src/renderer/pages/agents/components/ScheduledTaskSidebar.tsx
  - src/renderer/components/app/sidebarIcons.tsx
  - src/renderer/hooks/agent/useTaskConversation.ts
  - src/renderer/services/taskConversation.ts
  - src/main/data/services/AgentTaskService.ts
  - src/main/data/db/seeding/seeders/scheduledTasksShortcutSeeder.ts
---

# Scheduled tasks page

English | [中文](scheduled-tasks-page.zh.md)

## Use the page

Open Scheduled tasks from the global sidebar. All shows the current page of each status group. Use the other tabs to filter by status. The pause filter includes missed tasks, marked “Missed scheduled time”. Select a card to read and continue its conversation. Each group has its own pagination, total, loading state, and retry action. Settings no longer has a Scheduled tasks entry. Old task links redirect here and preserve the selected task, run, and notification. Selecting a scheduled-task notification opens its recorded run. An error summary is shown only when the notification matches the selected task.

Add scheduled task opens the shared creation form in the current window. Successful creation closes the form and refreshes the list with the current filter and page preserved. It does not open the new task or issue a run command. An active or ordinary paused task with no execution shows a waiting state. A completed or missed task without an available conversation shows the unavailable-conversation feedback. Pausing affects future scheduling; it does not cancel an execution already in progress.

The three-dot menu on each card offers actions for the task’s state. Active tasks can pause, ordinary paused tasks can continue, and both support Run now, Edit, and Delete. Completed tasks retain history selection, conversation continuation, and Delete. Missed tasks also support Run now and Edit, without a pause/resume control. Completed means the one-shot schedule fired, not that its output succeeded. Stored records and shared APIs remain unchanged. Delete uses destructive styling and requires confirmation. The dialog shows a short title and a separate description warning that all associated conversations move to the Recycle Bin. Deletion stops pending runs and archives both reused and per-run conversations. Task deletion and conversation archival commit together; a failed transaction preserves both. Editing opens the shared form with the current task values.

## Cards and conversation header

Each card shows the task name, owning Agent, schedule, and prompt preview. Hover over the status dot to read its label. Green means active, amber means paused (including missed tasks), and blue means completed.

The Back button returns to the task list with its filter and group pages preserved. The menu next to Back opens the grouped task list for quick switching. Selecting the current task preserves the run. Switching to another task clears the previous run selection. The top row contains Back, the task switcher, the task name, and the same actions as the task card. The conversation header below shows the agent name, schedule, execution summary, run selector, and applicable history actions. It replaces the Agent, model, and workspace controls on this page only. Message sender information and the conversation composer remain unchanged. Selecting a task or switching tabs does not start an execution.

Task conversations stay out of desktop ordinary Agent topic lists and recent-topic restoration. Remote session discovery includes them so existing mobile clients can open scheduled results. The internal session-list query requires an explicit `ordinary` or `all-conversations` scope. After deleting a task, restoring one of its conversations from the Recycle Bin returns it to its owning Agent as an ordinary topic. Restoring a conversation does not recreate the task or change its historical run records.

## Conversation selection

- The route stores `taskId` and an optional `runId`. A URL `sessionId` is not accepted as proof of ownership.
- An explicit run must belong to the selected task. Its missing or deleted conversation is not replaced with another run.
- Otherwise, a valid bound reuse session takes priority over the most recent available execution conversation.
- Automatic lookup reads at most two pages of 50 logs. Continue searching loads one additional page. Reaching the automatic budget does not mean history is exhausted.
- A new execution offers an explicit switch; it does not replace the conversation being read or edited. Switching tasks invalidates the previous lookup.
- Conversation messages, tools, approvals, and busy-state protection use the existing Agent chat runtime. Leaving the page does not stop scheduling.

A task that reuses a session reads the General Settings compression threshold when it runs. Native compaction keeps the same session. If a reused run ends with a context-limit error or the local Agent cannot restore the conversation, the next fire can start fresh. Earlier run records still open their original sessions. A scheduled Claude tool permission denial or ACP output limit is recorded as a failed run, with any reply preserved in the conversation. A run that cannot start because its reused session is busy is shown as skipped. If this was a manual catch-up for a missed task, Run now remains available.

## Read and command boundaries

`GET /agent-tasks` accepts optional `status`: `active`, `paused`, `completed`, or `missed`, or a non-empty list of those states. Paused requests `['paused', 'missed']` and receives one combined ordering, total, and page. Omission preserves the existing unfiltered list. The service derives and filters status before counting and slicing; it still scans candidate schedules in the main process.

Each of the three task groups returns at most 50 items per page, for at most 150 displayed tasks. Each group paginates and retries independently. State changes preserve the selected task and conversation. Only the selected task loads execution history and conversation messages. Log pages use the existing job service's SQL limit, offset, and count. Run summaries and Agent names use batch reads; the page adds no polling timer.

Creation, pause, resume, explicit execution, editing, and deletion use the existing `ai.agent.task.*` commands. Opening the menu does not execute a command. Conversation messages do not update the task prompt or schedule.

The [remote Task API](../../../../packages/remote-protocol/README.md#task-queries) reads these same business owners through an independent public schema. Its run status preserves queued work and pending cancellation, while desktop logs retain their existing presentation. No second task store is maintained.

## Shortcut upgrades

New installations receive the default `core.app` shortcut. A versioned seeder inserts it once into existing `ui.sidebar_shortcut` lists, after Chat and Agents when present, without reordering existing items. An existing task shortcut stays in place. Removing the shortcut after this upgrade is respected on restart.

The [Spec](../../../../.agents/notes/proposed/feature/2026-10-31-scheduled-tasks-page.md) owns the rationale and acceptance criteria.
