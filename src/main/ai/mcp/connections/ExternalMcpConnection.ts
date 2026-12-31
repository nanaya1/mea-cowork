import { AsyncLocalStorage } from 'node:async_hooks'

import {
  SdkError,
  SdkErrorCode,
  SdkHttpError,
  SSEClientTransport,
  SseError,
  StreamableHTTPClientTransport,
  type Transport,
  UnauthorizedError
} from '@modelcontextprotocol/client'
import { StdioClientTransport, type StdioServerParameters } from '@modelcontextprotocol/client/stdio'

import { application } from '@application'
import { loggerService } from '@logger'
import { fetchFromDataSpace } from '@main/core/window/dataSpaceSession'
import { t } from '@main/i18n'
import { defaultAppHeaders, mergeHeaders } from '@main/utils/http'
import { removeEnvProxy } from '@main/utils/processRunner'
import type { McpServer, McpServerType } from '@shared/data/types/mcpServer'
import { BuiltinMcpServerNames } from '@shared/utils/mcp'

import { McpConfigurationError, normalizeMcpTransportError } from '../failureFacts'
import { buildStdioEnvironment, type LaunchCommand, resolveNpxFallback } from '../mcpLaunch'
import { resolveStdioLaunch } from '../mcpStdioLaunch'
import { CallBackServer } from '../oauth/callback'
import {
  McpAuthorizationCompleted,
  McpOAuthCoordinator,
  type McpAuthorizationLease
} from '../oauth/McpOAuthCoordinator'
import { withPhmDiscovery } from '../oauth/phmDiscovery'
import { McpOAuthClientProvider } from '../oauth/provider'
import { oauthServerUrlHash } from '../oauth/storage'
import { getBuiltinAutoInstallEnv } from '../servers/factory'
import { ClientMcpConnection } from './ClientMcpConnection'
import type { McpConnection, McpConnectionEvents } from './McpConnection'

type UrlTransport = SSEClientTransport | StreamableHTTPClientTransport
const logger = loggerService.withContext('ExternalMcpConnection')

export interface ExternalMcpConnectionLog {
  info(message: string, data?: unknown): void
  warn(message: string, data?: unknown): void
  stdio(message: string): void
}

function transportCandidates(server: McpServer): McpServerType[] | null {
  if (!server.baseUrl) return null
  if (server.type === 'sse') return ['sse', 'streamableHttp']
  if (server.type === 'streamableHttp') return ['streamableHttp', 'sse']
  return null
}

/**
 * QVeris prefers OAuth sign-in; its static Bearer header (from QVERIS_API_KEY) is only a
 * fallback credential, so the OAuth provider stays attached and a cached token overrides it.
 */
function prefersOAuth(server: Pick<McpServer, 'installSource' | 'name' | 'headers'>): boolean {
  if (server.installSource === 'builtin' && server.name === BuiltinMcpServerNames.qveris) return true
  // `headers` reaches here unnormalized, so match Authorization case-insensitively.
  return !Object.keys(server.headers ?? {}).some((key) => key.toLowerCase() === 'authorization')
}

function isStdioStartupFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const { code } = error as NodeJS.ErrnoException
  return (
    code === SdkErrorCode.ConnectionClosed ||
    code === 'ENOENT' ||
    code === 'EACCES' ||
    code === 'EPERM' ||
    code === 'ENOEXEC' ||
    code === 'EINVAL' ||
    code === 'EPIPE'
  )
}

function isTransportFallbackError(error: unknown): boolean {
  if (error instanceof SseError) return error.code === 405
  if (error instanceof SdkHttpError) return error.status === 404 || error.status === 405
  return false
}

// A probe failure without HTTP status also suggests a server predating server/discover.
// The retry is single-shot and rethrows the original probe error if it fails.
function isLegacyProbeRejection(error: unknown): error is SdkError {
  if (!SdkError.isInstance(error) || error.code !== SdkErrorCode.EraNegotiationFailed) return false
  return SdkHttpError.isInstance(error) ? error.status >= 500 : true
}

function createClient(
  appVersion: string,
  events: McpConnectionEvents,
  versionMode: 'auto' | 'legacy' = 'auto'
): ClientMcpConnection {
  return new ClientMcpConnection(
    { name: 'MEA Cowork', version: appVersion },
    {
      capabilities: {
        elicitation: { form: {}, url: {} },
        sampling: {},
        roots: {}
      },
      versionNegotiation:
        versionMode === 'auto' ? { mode: 'auto', probe: { timeoutMs: 10_000, maxRetries: 0 } } : { mode: 'legacy' }
    },
    events
  )
}

export async function createExternalMcpConnection({
  server,
  appVersion,
  events,
  log,
  connectTimeoutMs,
  oauthCoordinator = new McpOAuthCoordinator(),
  allowInteractiveAuthorization = true,
  authorizationWindowId,
  onAuthorizationStarted,
  signal
}: {
  server: McpServer
  appVersion: string
  events: McpConnectionEvents
  log: ExternalMcpConnectionLog
  connectTimeoutMs: number
  oauthCoordinator?: McpOAuthCoordinator
  allowInteractiveAuthorization?: boolean
  authorizationWindowId?: string
  onAuthorizationStarted?: () => void
  signal?: AbortSignal
}): Promise<McpConnection> {
  const authProvider = new McpOAuthClientProvider({
    serverUrlHash: oauthServerUrlHash(server.baseUrl || '')
  })
  const { reference, baseUrl } = server
  if (
    reference &&
    baseUrl &&
    (reference.startsWith('cowork-resource:mcp:') || reference.startsWith('cowork-engineer:mcp:resource:'))
  ) {
    authProvider.resolveAuthorizationUrl = async (url, signal, discoveredEndpoint) => {
      const { withManagedMcpTicket } = await import('@main/enterprise/personalResourceCatalog')
      return withManagedMcpTicket(reference, baseUrl, url, signal, discoveredEndpoint)
    }
  }
  const headers = mergeHeaders(defaultAppHeaders(), server.headers)
  const useOAuth = prefersOAuth(server)
  logger.info('MCP connection configured', {
    serverId: server.id,
    serverName: server.name,
    serverType: server.type,
    installSource: server.installSource,
    useOAuth,
    hasAuthorizationHeader: Object.keys(headers).some((key) => key.toLowerCase() === 'authorization')
  })
  const fallbackAuthorization = useOAuth ? headers.authorization : undefined
  // Keep fallback Bearer out of `requestInit.headers` so the SDK's OAuth `/token` requests stay public-client.
  const requestHeaders = useOAuth
    ? Object.fromEntries(Object.entries(headers).filter(([key]) => key !== 'authorization'))
    : headers
  const args = [...(server.args || [])]
  const lifetime = new AbortController()
  type AuthOperation = { signal: AbortSignal; lease?: McpAuthorizationLease; callback?: CallBackServer }
  const authOperations = new AsyncLocalStorage<AuthOperation>()
  const initialAuthorization: AuthOperation = {
    signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(connectTimeoutMs), ...(signal ? [signal] : [])])
  }
  let connecting = true
  let connected = false
  let authorizationAttempted = false
  let interactiveAuthAvailable = allowInteractiveAuthorization
  let activeConnection: ClientMcpConnection | undefined
  authProvider.beginAuthorization = async () => {
    if (connecting) authorizationAttempted = true
    const operation = authOperations.getStore() ?? initialAuthorization
    const windowId = connecting ? authorizationWindowId : activeConnection?.getInteractionContext()?.windowId
    const window = windowId ? application.get('WindowManager').getWindow(windowId) : undefined
    if (connecting ? !interactiveAuthAvailable || (Boolean(windowId) && !window) : !window)
      throw new UnauthorizedError(t('settings.mcp.oauth.required'))
    const windowClosed = new AbortController()
    const close = () => windowClosed.abort(new Error('MCP authorization window closed'))
    window?.once('closed', close)
    try {
      operation.lease = await oauthCoordinator.begin(
        authProvider.config.serverUrlHash,
        AbortSignal.any([operation.signal, windowClosed.signal])
      )
      operation.lease.signal.addEventListener('abort', () => window?.removeListener('closed', close), { once: true })
      if (connecting) onAuthorizationStarted?.()
    } catch (error) {
      window?.removeListener('closed', close)
      throw error
    }
  }

  let retryWithBun: (() => Promise<Transport | undefined>) | undefined
  const createTransport = async (typeOverride?: McpServerType): Promise<Transport> => {
    if (server.baseUrl) {
      const serverUrl = new URL(server.baseUrl)
      const request = withPhmDiscovery(serverUrl, fetchFromDataSpace)
      const fetchUrl = async (input: RequestInfo | URL, init?: RequestInit) => {
        const target = input.toString()
        const method = init?.method ?? 'GET'
        let safeTarget = target
        try {
          const parsedTarget = new URL(target)
          safeTarget = `${parsedTarget.origin}${parsedTarget.pathname}`
        } catch {
          // Keep malformed targets out of diagnostic output.
          safeTarget = '[invalid URL]'
        }
        let requestInit = init
        if (fallbackAuthorization && target === serverUrl.href) {
          const merged = new Headers(init?.headers)
          if (!merged.has('authorization')) {
            merged.set('authorization', fallbackAuthorization)
            requestInit = { ...init, headers: merged }
          }
        }
        const startedAt = Date.now()
        const requestLogger = logger.withContext('ExternalMcpConnection', {
          serverId: server.id,
          serverName: server.name
        })
        requestLogger.debug('MCP HTTP request started', {
          method,
          url: safeTarget,
          transport: typeOverride ?? server.type ?? 'sse'
        })
        try {
          const response = await request(target, requestInit)
          requestLogger.debug('MCP HTTP response received', {
            method,
            url: safeTarget,
            status: response.status,
            durationMs: Date.now() - startedAt,
            wwwAuthenticate: response.headers.get('www-authenticate')
          })
          return response
        } catch (error) {
          requestLogger.warn('MCP HTTP request failed', {
            method,
            url: safeTarget,
            durationMs: Date.now() - startedAt,
            error: error instanceof Error ? error.message : String(error)
          })
          throw normalizeMcpTransportError(error)
        }
      }
      const type = typeOverride ?? server.type ?? 'sse'
      if (type === 'streamableHttp') {
        return wrapOAuthTransport(
          new StreamableHTTPClientTransport(serverUrl, {
            fetch: fetchUrl,
            requestInit: { headers: requestHeaders },
            ...(useOAuth ? { authProvider } : {})
          })
        )
      }
      if (type === 'sse') {
        return wrapOAuthTransport(
          new SSEClientTransport(serverUrl, {
            fetch: fetchUrl,
            requestInit: { headers: requestHeaders },
            ...(useOAuth ? { authProvider } : {})
          })
        )
      }
      throw new Error(`Unsupported URL transport: ${type}`)
    }

    if (!server.command) {
      throw new McpConfigurationError('Either baseUrl or command must be provided')
    }

    const { launch, loginShellEnv, serverEnv } = await resolveStdioLaunch({
      server,
      args,
      signal: initialAuthorization.signal,
      logger: loggerService.withContext('ExternalMcpConnection', { serverId: server.id })
    })
    if (launch.unavailableReason) throw new McpConfigurationError(launch.unavailableReason)
    if (launch.resolution === 'unresolved') {
      log.warn('Could not resolve the stdio command; attempting the configured command', { command: launch.command })
    }
    Object.assign(serverEnv, launch.env, getBuiltinAutoInstallEnv(server))
    const createStdio = (runner: LaunchCommand) => {
      const shellEnv = { ...loginShellEnv }
      if (runner.command.includes('bun')) removeEnvProxy(shellEnv)
      const parameters: StdioServerParameters = {
        command: runner.command,
        args: runner.args,
        env: buildStdioEnvironment(shellEnv, serverEnv),
        stderr: 'pipe',
        ...(server.dxtPath ? { cwd: server.dxtPath } : {})
      }
      const transport = new StdioClientTransport(parameters)
      transport.stderr?.on('data', (data) => log.stdio(data.toString().trim()))
      return transport
    }
    retryWithBun = async () => {
      const fallback = await resolveNpxFallback(launch)
      initialAuthorization.signal.throwIfAborted()
      return fallback && createStdio(fallback)
    }
    return createStdio(launch)
  }

  authProvider.prepareAuthorization = async (state) => {
    const operation = authOperations.getStore() ?? initialAuthorization
    if (!operation.lease || operation.callback) throw new UnauthorizedError()
    operation.callback = new CallBackServer({
      port: authProvider.config.callbackPort,
      path: authProvider.config.callbackPath,
      state,
      signal: operation.lease.signal
    })
    try {
      await operation.callback.getServer
    } catch (error) {
      await operation.callback?.close().catch(() => undefined)
      operation.callback = undefined
      const code = (error as NodeJS.ErrnoException)?.code
      throw new Error(
        t('settings.mcp.oauth.callback.listen_error', {
          port: authProvider.config.callbackPort,
          reason: code ?? (error instanceof Error ? error.message : String(error))
        }),
        { cause: error }
      )
    }
    operation.lease.signal.throwIfAborted()
    return operation.lease.signal
  }

  const releasePendingAuthorization = async (operation: AuthOperation, reason: unknown): Promise<void> => {
    const callback = operation.callback
    operation.callback = undefined
    await callback?.close().catch(() => undefined)
    if (operation.lease) {
      const lease = operation.lease
      operation.lease = undefined
      lease.finish(reason)
    }
  }

  const authenticate = async (transport: UrlTransport, operation: AuthOperation): Promise<void> => {
    const { callback, lease } = operation
    if (!lease) throw new UnauthorizedError()
    try {
      if (!callback) throw new UnauthorizedError()
      const params = await callback.waitForAuthCallback()
      await authProvider.validateCallbackState(params)
      lease.signal.throwIfAborted()
      await authProvider.withAuthorizationCallback(() => transport.finishAuth(params))
      lease.finish()
    } catch (error) {
      lease.finish(error)
      throw error
    } finally {
      operation.callback = undefined
      operation.lease = undefined
    }
  }

  function wrapOAuthTransport<T extends UrlTransport>(transport: T): T {
    if (!useOAuth) return transport
    const wire: Transport = transport
    const send = wire.send.bind(wire)
    wire.send = (message, options) => {
      if (connecting) return send(message, options)
      const operation: AuthOperation = {
        signal: AbortSignal.any([lifetime.signal, ...(options?.requestSignal ? [options.requestSignal] : [])])
      }
      return authOperations.run(operation, () =>
        authProvider.withAuthorizationFlow(async () => {
          for (let attempt = 0; ; attempt++) {
            operation.signal.throwIfAborted()
            try {
              return await send(message, options)
            } catch (error) {
              // These errors arise from a rejected HTTP auth challenge, before the tool was accepted.
              if (attempt < 2 && error instanceof McpAuthorizationCompleted) {
                authProvider.reloadCredentials()
                continue
              }
              if (attempt < 2 && UnauthorizedError.isInstance(error) && operation.lease) {
                await authenticate(transport, operation)
                continue
              }
              if (operation.lease) {
                await releasePendingAuthorization(operation, error)
              }
              throw error
            }
          }
        })
      )
    }
    return transport
  }

  const finishConnection = (connection: ClientMcpConnection): McpConnection => {
    connected = true
    connecting = false
    activeConnection = connection
    connection.addCloseHook(async () => {
      lifetime.abort()
      authProvider.prepareAuthorization = undefined
      authProvider.beginAuthorization = undefined
    })
    return connection
  }

  const isUrlTransport = (transport: Transport): transport is UrlTransport =>
    transport instanceof SSEClientTransport || transport instanceof StreamableHTTPClientTransport

  const connectWithOAuth = async (
    candidate: McpServerType | undefined,
    versionMode: 'auto' | 'legacy'
  ): Promise<{ connection: ClientMcpConnection; authenticated: boolean }> => {
    let connection = createClient(appVersion, events, versionMode)
    activeConnection = connection
    let transport = await createTransport(candidate)
    try {
      await authProvider.withAuthorizationFlow(() =>
        connection.connect(transport, { timeout: connectTimeoutMs, signal: initialAuthorization.signal })
      )
      return { connection, authenticated: false }
    } catch (error) {
      if (
        isUrlTransport(transport) &&
        ((initialAuthorization.callback && UnauthorizedError.isInstance(error)) ||
          error instanceof McpAuthorizationCompleted)
      ) {
        try {
          if (error instanceof McpAuthorizationCompleted) authProvider.reloadCredentials()
          else await authenticate(transport, initialAuthorization)
          interactiveAuthAvailable = false
          await connection.close().catch(() => undefined)
          connection = createClient(appVersion, events, versionMode)
          activeConnection = connection
          transport = await createTransport(candidate)
          await authProvider.withAuthorizationFlow(() =>
            connection.connect(transport, { timeout: connectTimeoutMs, signal: initialAuthorization.signal })
          )
          return { connection, authenticated: true }
        } catch (oauthError) {
          await connection.close().catch(() => undefined)
          throw oauthError
        }
      }
      await connection.close().catch(() => undefined)
      throw error
    }
  }

  try {
    const candidates = transportCandidates(server) ?? [undefined]
    let lastError: unknown

    for (const candidate of candidates) {
      try {
        const { connection, authenticated } = await connectWithOAuth(candidate, 'auto')
        if (authenticated) log.info('Server authenticated', { era: connection.era })
        else log.info('Server connected', { era: connection.era, serverVersion: connection.serverVersion })
        return finishConnection(connection)
      } catch (error) {
        lastError = error
        await releasePendingAuthorization(initialAuthorization, error)

        if (retryWithBun && !initialAuthorization.signal.aborted && isStdioStartupFailure(error)) {
          const fallback = await retryWithBun()
          if (fallback) {
            log.warn('System npx failed during startup; retrying with bundled Bun', error)
            const retry = createClient(appVersion, events)
            activeConnection = retry
            try {
              await retry.connect(fallback, { timeout: connectTimeoutMs, signal: initialAuthorization.signal })
              log.info('Server connected with bundled Bun', { era: retry.era, serverVersion: retry.serverVersion })
              return finishConnection(retry)
            } catch (retryError) {
              await retry.close().catch(() => undefined)
              throw retryError
            }
          }
        }
        if (isLegacyProbeRejection(error) && !initialAuthorization.signal.aborted && Boolean(server.baseUrl)) {
          log.warn('Server rejected probe; retrying in legacy mode', {
            status: SdkHttpError.isInstance(error) ? error.status : undefined,
            message: error.message
          })
          authorizationAttempted = false
          try {
            const { connection, authenticated } = await connectWithOAuth(candidate, 'legacy')
            if (authenticated) log.info('Server authenticated', { era: connection.era })
            else log.info('Server connected', { era: connection.era, serverVersion: connection.serverVersion })
            return finishConnection(connection)
          } catch (legacyError) {
            await releasePendingAuthorization(initialAuthorization, legacyError)
            if (candidate && candidate !== candidates.at(-1) && isTransportFallbackError(legacyError)) {
              lastError = legacyError
              log.warn('Transport mismatch; trying fallback', { candidate })
              continue
            }
            if (
              authorizationAttempted ||
              UnauthorizedError.isInstance(legacyError) ||
              legacyError instanceof McpAuthorizationCompleted
            ) {
              throw legacyError
            }
            log.warn('Legacy retry failed', legacyError)
            throw error
          }
        }
        if (candidate && candidate !== candidates.at(-1) && isTransportFallbackError(error)) {
          log.warn('Transport mismatch; trying fallback', { candidate })
          continue
        }
        throw error
      }
    }

    throw lastError ?? new Error('Failed to connect to MCP server')
  } finally {
    if (!connected) {
      lifetime.abort()
      await releasePendingAuthorization(initialAuthorization, new Error('MCP connection authorization failed'))
      authProvider.prepareAuthorization = undefined
      authProvider.beginAuthorization = undefined
    }
  }
}

export const externalMcpConnectionInternals = {
  isLegacyProbeRejection,
  isTransportFallbackError,
  transportCandidates,
  prefersOAuth
}
