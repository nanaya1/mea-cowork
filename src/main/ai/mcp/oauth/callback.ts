import http from 'http'
import { URL } from 'url'

import { UnauthorizedError } from '@modelcontextprotocol/client'

import { loggerService } from '@logger'
import { t } from '@main/i18n'

import type { OAuthCallbackServerOptions } from './types'

const logger = loggerService.withContext('Mcp:OAuthCallbackServer')

// MEA:mcp-connector-discovery One loopback listener per port, one registration per OAuth flow.
class CallbackListener {
  readonly sessions = new Map<string, CallBackServer>()
  readonly ready: Promise<http.Server>

  constructor(port: number) {
    const server = http.createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Connection', 'close')
      if (req.method !== 'GET' || !req.url?.startsWith('/')) {
        res.writeHead(400).end()
        return
      }
      try {
        const url = new URL(req.url, `http://127.0.0.1:${port}`)
        const params = url.searchParams
        const states = params.getAll('state')
        const session = states.length === 1 ? this.sessions.get(states[0]) : undefined
        if (!session || !session.accept(url.pathname, params)) {
          res.writeHead(400).end('Invalid or expired OAuth callback')
          return
        }
        const title = t('settings.mcp.oauth.callback.title')
        const message = t('settings.mcp.oauth.callback.message')

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`
              <!DOCTYPE html>
              <html>
                <head>
                  <meta charset="utf-8">
                  <title>${title}</title>
                  <style>
                    body {
                      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                      display: flex;
                      justify-content: center;
                      align-items: center;
                      height: 100vh;
                      margin: 0;
                      background: #ffffff;
                    }
                    .container {
                      text-align: center;
                      padding: 2rem;
                    }
                    h1 {
                      color: #2d3748;
                      margin: 0 0 0.5rem 0;
                      font-size: 24px;
                      font-weight: 600;
                    }
                    p {
                      color: #718096;
                      margin: 0;
                      font-size: 14px;
                    }
                  </style>
                </head>
                <body>
                  <div class="container">
                    <h1>${title}</h1>
                    <p>${message}</p>
                  </div>
                </body>
              </html>
            `)
      } catch {
        res.writeHead(500).end('Internal Server Error')
      }
    })
    this.ready = new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject)
        server.on('error', (error) => logger.error('OAuth callback server error:', error))
        resolve(server)
      })
    })
  }
}

const listeners = new Map<number, CallbackListener>()

export class CallBackServer {
  private readonly listener: CallbackListener
  private readonly result = Promise.withResolvers<URLSearchParams>()
  private consumed = false

  constructor(private readonly options: OAuthCallbackServerOptions) {
    const { port, state, signal } = options
    signal?.throwIfAborted()
    if (!state) throw new Error('Missing OAuth state')
    this.listener = listeners.get(port) ?? new CallbackListener(port)
    if (this.listener.sessions.has(state)) throw new Error('Duplicate OAuth state')
    listeners.set(port, this.listener)
    this.listener.sessions.set(state, this)
    // Cancellation can precede the SDK attaching its waiter.
    void this.result.promise.catch(() => undefined)
    signal?.addEventListener('abort', this.abort, { once: true })
    void this.listener.ready.catch(() => this.close())
  }

  get getServer() {
    return this.listener.ready
  }

  accept(path: string, params: URLSearchParams): boolean {
    if (this.consumed || path !== this.options.path) return false
    const values = [...params.getAll('code'), ...params.getAll('error')]
    if (values.length !== 1 || !values[0]) return false
    this.consumed = true
    // Preserve iss and all other parameters for the SDK's issuer validation.
    this.result.resolve(params)
    return true
  }

  private abort = () => {
    const reason = this.options.signal?.reason
    this.result.reject(
      reason instanceof DOMException && reason.name === 'TimeoutError'
        ? new UnauthorizedError(t('settings.mcp.oauth.not_completed'))
        : reason
    )
    void this.close()
  }

  async close(): Promise<void> {
    const { port, state, signal } = this.options
    signal?.removeEventListener('abort', this.abort)
    const { sessions, ready } = this.listener
    if (sessions.get(state) !== this) return
    sessions.delete(state)
    this.result.reject(new UnauthorizedError())
    if (sessions.size) return
    const server = await ready.catch(() => undefined)
    // Another flow may have registered while the listener was starting.
    if (sessions.size || listeners.get(port) !== this.listener) return
    listeners.delete(port)
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
        server.closeAllConnections()
      })
    }
  }

  async waitForAuthCallback(timeoutMs = 300_000): Promise<URLSearchParams> {
    const timer = setTimeout(() => {
      this.result.reject(new UnauthorizedError(t('settings.mcp.oauth.not_completed')))
    }, timeoutMs)
    try {
      return await this.result.promise
    } finally {
      clearTimeout(timer)
      await this.close()
    }
  }
}
