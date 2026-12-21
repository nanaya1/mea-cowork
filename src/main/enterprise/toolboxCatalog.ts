import { shell } from 'electron'

import { requirePersonalResourceSession } from './personalAccountRuntime'
import { launchTool, listTools, toolCover, ToolboxAccessError } from './ToolboxClient'
import { authorizeToolView, reconcileToolViews } from './toolboxWebview'

type Directory = Awaited<ReturnType<typeof listTools>>
type Selection = { scope: string; code: string }
let current: { session: ReturnType<typeof requirePersonalResourceSession>; directory: Directory } | undefined
let generation = 0

export async function refreshToolbox(signedIn: boolean): Promise<Directory> {
  const request = ++generation
  const empty = { scope: '', items: [] }
  if (!signedIn) {
    current = undefined
    reconcileToolViews('', new Set())
    return empty
  }
  const session = requirePersonalResourceSession()
  if (
    current &&
    (current.session.userId !== session.userId || current.session.serverInstanceId !== session.serverInstanceId)
  )
    current = undefined
  try {
    const directory = await listTools(session)
    session.assertCurrent()
    if (request !== generation) throw new Error('Superseded toolbox request')
    reconcileToolViews(directory.scope, new Set(directory.items.map((item) => item.code)))
    current = { session, directory }
    return directory
  } catch (error) {
    if (request === generation) {
      current = undefined
      if (error instanceof ToolboxAccessError) {
        reconcileToolViews('', new Set())
        return empty
      }
    }
    throw error
  }
}

function select({ scope, code }: Selection, cover = false) {
  if (
    !current ||
    current.directory.scope !== scope ||
    !current.directory.items.some((item) => item.code === code && (!cover || item.coverPath))
  )
    throw new Error('Unavailable tool')
  current.session.assertCurrent()
  return current.session
}

export async function readToolboxCover(input: Selection) {
  const session = select(input, true)
  const value = await toolCover(session, input.code)
  select(input, true)
  return value
}

export async function openToolboxItem(input: Selection & { external: boolean }) {
  const session = select(input)
  const target = await launchTool(session, input.scope, input.code, input.external)
  select(input)
  if (target.openMode === 'BROWSER') {
    await shell.openExternal(target.url)
    return null
  }
  authorizeToolView(input.code, input.scope, target.url, session.assertCurrent)
  return { name: target.name, url: target.url }
}
