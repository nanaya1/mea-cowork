/**
 * Ambient globals available to a MEA Cowork mini app.
 *
 * Drop this file into your project and reference it from `tsconfig.json`
 * (`"include": ["meacowork.d.ts", "src"]`) — nothing to import, `meacowork` is a global.
 *
 * The method set is checked against the host's routing table in CI
 * (`src/main/features/miniApp/runtime/__tests__/apiSurface.test.ts`); parameter and
 * return shapes are documented in `capabilities.md`.
 */

declare global {
  const meacowork: MeaCoworkApi
  /** @deprecated Use meacowork. */
  const cherry: MeaCoworkApi

  interface Window {
    readonly meacowork: MeaCoworkApi
    /** @deprecated Use window.meacowork. */
    readonly cherry: MeaCoworkApi
  }

  // Legacy SDK type names.
  type CherryErrorName = MeaCoworkErrorName
  type CherryError = MeaCoworkError
  type CherryApi = MeaCoworkApi
  type CherryEvent = MeaCoworkEvent
  type CherryEventPayload = MeaCoworkEventPayload
  type CherryChatParams = MeaCoworkChatParams
  type CherryUsage = MeaCoworkUsage
  type CherryAi = MeaCoworkAi
  type CherryStorage = MeaCoworkStorage
  type CherryFile = MeaCoworkFile
  type CherryApp = MeaCoworkApp
  type CherryNotification = MeaCoworkNotification
  type CherryClipboard = MeaCoworkClipboard
  type CherryFetchParams = MeaCoworkFetchParams
  type CherryNetwork = MeaCoworkNetwork

  type MeaCoworkErrorName =
    | 'PermissionDenied'
    | 'QuotaExceeded'
    | 'RateLimited'
    | 'Unavailable'
    | 'InvalidArgument'
    | 'Cancelled'
    | 'Internal'

  /** Every rejection from `meacowork.*` is this exact plain object — not an `Error` instance, no stack, no host paths. */
  interface MeaCoworkError {
    name: MeaCoworkErrorName
    message: string
  }

  interface MeaCoworkApi {
    app: MeaCoworkApp
    ai: MeaCoworkAi
    storage: MeaCoworkStorage
    file: MeaCoworkFile
    notification: MeaCoworkNotification
    network: MeaCoworkNetwork
    clipboard: MeaCoworkClipboard
    /** The only inbound channel. Returns an unsubscribe function. */
    on<E extends MeaCoworkEvent>(event: E, handler: (payload: MeaCoworkEventPayload[E]) => void): () => void
  }

  type MeaCoworkEvent = 'app.visibilityChange' | 'app.localeChange'

  interface MeaCoworkEventPayload {
    /** The host hides pooled apps with `display: none`, so Page Visibility never fires — this does. */
    'app.visibilityChange': { visible: boolean }
    /** `navigator.language` does not update inside the sandbox — this does. */
    'app.localeChange': { locale: string }
  }

  /** Text only — there is no image input channel, which is why `vision` is not reported. */
  interface MeaCoworkChatParams {
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
    /** Whether a reasoning model may think first. `'off'` when omitted; ignored by models that cannot switch. */
    reasoning?: 'on' | 'off'
    /** Which of the user's two model slots answers; `'default'` when omitted. */
    model?: 'default' | 'quick'
  }

  /** Byte and item counts for one namespace, alongside the limits they are measured against. */
  interface MeaCoworkUsage {
    bytes: number
    count: number
    bytesLimit: number
    countLimit: number
  }

  interface MeaCoworkAi {
    /** Resolves when the stream ends; the text arrives through `onChunk` as plain deltas. */
    chat(
      params: MeaCoworkChatParams,
      options: { onChunk: (text: string) => void; callId?: string }
    ): Promise<{ ok: true }>
    /** Stops a call started with `callId`. Unknown ids are ignored, not errors. */
    cancel(callId: string): Promise<{ ok: true }>
    /**
     * Describes the slot you are about to call — never the model behind it.
     *
     * An unusable slot is a VALUE, not a rejection: `available: false` means the user has
     * configured no model there (or deleted the one they had), so branch on it rather than
     * wrapping the call in a `catch`. Only a `model` you made up rejects.
     */
    getCapabilities(params?: {
      model?: 'default' | 'quick'
    }): Promise<{ available: false } | { available: true; reasoning: boolean; contextWindow: number | null }>
  }

  interface MeaCoworkStorage {
    get(key: string): Promise<{ value: string | null }>
    set(key: string, value: string): Promise<{ ok: true }>
    delete(key: string): Promise<{ ok: true }>
    keys(): Promise<{ keys: string[] }>
    usage(): Promise<MeaCoworkUsage>
  }

  interface MeaCoworkFile {
    /** `data` is base64 — the bridge carries no binary types. */
    save(name: string, data: string): Promise<{ ok: true }>
    load(name: string): Promise<{ data: string | null }>
    list(): Promise<{ names: string[] }>
    /** Idempotent: deleting a name that does not exist still resolves `ok`. */
    delete(name: string): Promise<{ ok: true }>
    usage(): Promise<MeaCoworkUsage>
    /**
     * Hands one of your files to the user through the host's save dialog; `{ saved: false }`
     * when they cancel. Only while the app is visible, one dialog at a time.
     */
    export(name: string, options?: { suggestedName?: string }): Promise<{ saved: boolean }>
  }

  interface MeaCoworkApp {
    /** No `theme`: use `matchMedia('(prefers-color-scheme: dark)')`, which also reports changes. */
    getInfo(): Promise<{ appId: string; version: string; hostVersion: string; locale: string }>
    /** Every DECLARED leaf and whether it is granted right now. Needs no permission itself. */
    getPermissions(): Promise<Record<string, boolean>>
  }

  interface MeaCoworkNotification {
    /** Over-long `title` / `body` are truncated, not rejected. */
    show(params: { title: string; body?: string }): Promise<{ ok: true }>
  }

  /** Plain text, both ways, and only while the app is visible and has keyboard focus — a background app is refused. */
  interface MeaCoworkClipboard {
    /** Whatever text is on the clipboard, clipped to 1 MB; `''` when there is none. */
    read(): Promise<{ text: string }>
    write(params: { text: string }): Promise<{ ok: true }>
  }

  interface MeaCoworkFetchParams {
    url: string
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD'
    /** `Host`, `Cookie`, `Origin` and the rest of the forbidden set are REJECTED, not stripped. */
    headers?: Record<string, string>
    /** base64 — the bridge carries no binary types. */
    body?: string
  }

  interface MeaCoworkNetwork {
    /**
     * The only way out. https only, no port, no IP literal, and only hosts this app's
     * manifest declares. A non-2xx status is a RESULT, not a rejection — only unreachable,
     * over-limit and not-permitted reject.
     */
    fetch(params: MeaCoworkFetchParams): Promise<{ status: number; headers: Record<string, string>; body: string }>
  }
}

export {}
