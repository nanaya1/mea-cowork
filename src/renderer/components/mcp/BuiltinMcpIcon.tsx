import { BookOpen, BrainCircuit, Car, CodeXml, Database, Folder, Globe, NotebookPen, PackagePlus, Search, SearchCode, Workflow, Wrench, type LucideIcon } from 'lucide-react'

import { getIconDisplayConfig } from '@renderer/components/icons/iconDisplayConfig'
import type { McpServerPreset } from '@shared/data/presets/mcpServers'
import { BuiltinMcpServerNames } from '@shared/utils/mcp'

const builtinMcpIcons: Partial<Record<McpServerPreset['name'], LucideIcon>> = {
  [BuiltinMcpServerNames.flomo]: NotebookPen,
  [BuiltinMcpServerNames.qveris]: SearchCode,
  [BuiltinMcpServerNames.mcpAutoInstall]: PackagePlus,
  [BuiltinMcpServerNames.sequentialThinking]: Workflow,
  [BuiltinMcpServerNames.fetch]: Globe,
  [BuiltinMcpServerNames.memory]: BrainCircuit,
  [BuiltinMcpServerNames.filesystem]: Folder,
  [BuiltinMcpServerNames.braveSearch]: Search,
  [BuiltinMcpServerNames.difyKnowledge]: BookOpen,
  [BuiltinMcpServerNames.python]: CodeXml,
  [BuiltinMcpServerNames.didiMcp]: Car,
  [BuiltinMcpServerNames.nowledgeMem]: Database
}

export function BuiltinMcpIcon({ name, large = false }: { name: McpServerPreset['name']; large?: boolean }) {
  const Icon = builtinMcpIcons[name] ?? Wrench
  const displayConfig = getIconDisplayConfig('mini-app', 'mcp')
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-muted text-foreground ${large ? 'size-14' : 'size-10'}`}
      style={{ borderRadius: displayConfig?.borderRadius }}>
      <Icon className={large ? 'size-10' : 'size-7'} strokeWidth={1.75} />
    </span>
  )
}
