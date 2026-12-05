import * as z from 'zod'

const endpointSchema = z.enum([
  'openai-responses',
  'openai-chat-completions',
  'anthropic-messages',
  'google-generate-content'
])
const snapshotSchema = z.object({
  serverInstanceId: z.string().min(1),
  userId: z.string().min(1),
  tenantId: z.string().regex(/^[1-9][0-9]*$/),
  status: z.enum(['PREPARING', 'READY', 'UNCONFIGURED']).optional(),
  providers: z
    .array(
      z.object({
        id: z.string().regex(/^[1-9][0-9]*$/),
        name: z.string().min(1),
        apiKey: z.string().trim().min(1),
        defaultChatEndpoint: endpointSchema,
        endpointConfigs: z.record(z.string(), z.object({ baseUrl: z.string() })),
        models: z.array(z.object({ id: z.string().min(1), endpointTypes: z.array(endpointSchema) })).max(4000)
      })
    )
    .max(100)
})

type PersonalModelIdentity = { serverInstanceId: string; userId: string }
export type PersonalModelSnapshot = z.infer<typeof snapshotSchema>

export function parsePersonalModelSnapshot(value: unknown, identity: PersonalModelIdentity): PersonalModelSnapshot {
  const parsed = snapshotSchema.safeParse(value)
  if (!parsed.success) throw new Error('Invalid Cowork model configuration')
  const snapshot = parsed.data
  if (snapshot.serverInstanceId !== identity.serverInstanceId || snapshot.userId !== identity.userId) {
    throw new Error('Cowork model configuration belongs to another account')
  }
  if (
    (snapshot.status === 'UNCONFIGURED' && snapshot.providers.length !== 0) ||
    (snapshot.status === 'READY' && snapshot.providers.length === 0)
  ) {
    throw new Error('Inconsistent Cowork model configuration status')
  }
  return snapshot
}

export class PersonalModelPreparationTimeoutError extends Error {
  constructor() {
    super('Cowork model preparation timed out')
    this.name = 'PersonalModelPreparationTimeoutError'
  }
}

/** 仅等待明确的准备状态，预算包含网络请求；取消时同时清除轮询和超时计时器。 */
export async function waitForPersonalModelConfig(
  load: (signal: AbortSignal) => Promise<unknown>,
  identity: PersonalModelIdentity,
  signal: AbortSignal,
  onPreparing: () => void
): Promise<PersonalModelSnapshot> {
  const deadline = new AbortController()
  const timeout = setTimeout(() => deadline.abort(new PersonalModelPreparationTimeoutError()), 60_000)
  timeout.unref()
  const bounded = AbortSignal.any([signal, deadline.signal])
  try {
    for (;;) {
      bounded.throwIfAborted()
      const snapshot = parsePersonalModelSnapshot(await load(bounded), identity)
      bounded.throwIfAborted()
      if (snapshot.status !== 'PREPARING') return snapshot
      // MEA:personal-profile-startup 准备中的响应不能清除本地已同步的密钥和模型。
      onPreparing()
      await waitForNextPoll(bounded)
    }
  } catch (error) {
    if (bounded.aborted) throw bounded.reason
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

function waitForNextPoll(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', cancel)
    const timer = setTimeout(() => {
      cleanup()
      resolve()
    }, 2000)
    const cancel = () => {
      clearTimeout(timer)
      cleanup()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}
