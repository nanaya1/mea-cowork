import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

import { t } from '@main/i18n'

import { OAuthServiceError } from '../errors'
import type { LoopbackCallbackConfig } from './types'

export class LoopbackCallbackTransport {
  private activeServers: Server[] = []
  private busy = false
  ready: Promise<void> = Promise.resolve()

  constructor(private readonly config: LoopbackCallbackConfig) {}

  get isActive(): boolean {
    return this.busy
  }

  /**
   * Atomically reserve this transport for one sign-in. Returns `false` if a
   * flow is already in progress. Must be called *synchronously* before any
   * `await` in the caller — checking `isActive` and then awaiting `createClient`
   * leaves a window where a second sign-in slips through, binds the same port,
   * hits `EADDRINUSE`, and its error handler `close()`s the shared servers,
   * killing the first flow mid-callback.
   */
  tryAcquire(): boolean {
    if (this.busy) return false
    this.busy = true
    return true
  }

  close(): void {
    for (const server of this.activeServers) {
      server.close()
    }
    this.activeServers = []
    this.busy = false
  }

  waitForAuthorizationCode(expectedState: string, signal: AbortSignal): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      // `AbortSignal.timeout` has no cancel: its internal timer fires ~10 min
      // later no matter what. Without this latch the stale abort would
      // `close()` the *shared* transport, tearing down a later sign-in's servers
      // mid-flight. Settle exactly once so a fired timer (or any late callback)
      // is a no-op.
      let settled = false
      const settleResolve = (code: string) => {
        if (settled) return
        settled = true
        resolve(code)
      }
      const settleReject = (error: unknown) => {
        if (settled) return
        settled = true
        this.close()
        reject(error)
      }

      const handleRequest = (req: IncomingMessage, res: ServerResponse) => {
        const url = new URL(req.url ?? '', this.config.redirectUri)
        if (url.pathname !== this.config.path) {
          res.writeHead(404).end()
          return
        }

        const error = url.searchParams.get('error')
        const code = url.searchParams.get('code')
        const state = url.searchParams.get('state')

        // MEA:oauth-branding 保留原回调页；本地端口无法复用管理端资源，使用独立的同风格中文页面。
        // const respond = (message: string) => {
        //   res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        //   res.end(
        //     `<!doctype html><html><body style="font-family:system-ui;text-align:center;padding-top:64px">` +
        //       `<h2>${message}</h2><p>You can close this window and return to MEA Cowork.</p></body></html>`
        //   )
        // }
        const respond = (success: boolean) => {
          // 固定简体中文，避免浏览器或客户端语言设置让结果页再次显示英文。
          const title = t(
            success ? 'settings.mcp.oauth.callback.title' : 'settings.mcp.oauth.not_completed',
            undefined,
            'zh-CN'
          )
          const message = t('settings.mcp.oauth.callback.message', undefined, 'zh-CN')
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
            'Content-Security-Policy':
              "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"
          })
          res.end(`<!doctype html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} · MEA Cowork</title>
    <style>
        :root {
            color-scheme: light;
            --reference-surface: #fff;
            --reference-background: #f4f6f9;
            --reference-line: #eaeaea;
            --reference-text: #171717;
            --reference-muted: #696969;
            --reference-green: #37ad62;
            --reference-green-dark: #237943;
            --reference-green-soft: #e2fbeb;
            --reference-error: #c9372c;
            --reference-error-soft: #fff0ee;
        }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            color: var(--reference-text);
            background: var(--reference-background);
            font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
        }
        main { min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 24px; }
        .callback-card { width: 100%; max-width: 480px; border: 1px solid var(--reference-line); border-radius: 16px; background: var(--reference-surface); }
        .brand { display: flex; align-items: center; gap: 10px; padding: 20px 28px; border-bottom: 1px solid var(--reference-line); font-size: 16px; font-weight: 600; }
        .brand-mark { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 6px; color: var(--reference-surface); background: var(--reference-green); font-size: 18px; }
        .result { padding: 40px 28px 44px; text-align: center; }
        .status-icon { display: grid; place-items: center; width: 64px; height: 64px; margin: 0 auto 24px; border-radius: 50%; color: var(--reference-green-dark); background: var(--reference-green-soft); }
        .status-icon::before { content: ""; width: 12px; height: 24px; margin-top: -6px; border: solid currentColor; border-width: 0 3px 3px 0; transform: rotate(45deg); }
        .failure .status-icon { color: var(--reference-error); background: var(--reference-error-soft); }
        .failure .status-icon::before { content: "!"; width: auto; height: auto; margin: 0; border: 0; transform: none; font-size: 32px; font-weight: 600; }
        h1 { margin: 0 0 12px; font-size: 24px; line-height: 1.5; font-weight: 600; }
        p { margin: 0; color: var(--reference-muted); font-size: 14px; line-height: 1.8; overflow-wrap: anywhere; }
        @media (max-width: 480px) {
            main { padding: 16px; }
            .brand { padding: 18px 24px; }
            .result { padding: 32px 24px 36px; }
            h1 { font-size: 22px; }
        }
    </style>
</head>
<body>
    <main>
        <section class="callback-card ${success ? 'success' : 'failure'}" aria-labelledby="callback-title">
            <header class="brand"><span class="brand-mark" aria-hidden="true">C</span>MEA Cowork</header>
            <div class="result">
                <div class="status-icon" aria-hidden="true"></div>
                <h1 id="callback-title">${title}</h1>
                <p>${message}</p>
            </div>
        </section>
    </main>
</body>
</html>`)
        }

        if (!state || state !== expectedState) {
          // respond('Sign-in failed')
          respond(false)
          return
        }
        if (error) {
          // respond('Sign-in failed')
          respond(false)
          settleReject(new OAuthServiceError(`OAuth provider returned error: ${error}`))
          return
        }
        if (!code) {
          // respond('Sign-in failed')
          respond(false)
          settleReject(new OAuthServiceError('No authorization code received'))
          return
        }

        // respond('Signed in successfully')
        respond(true)
        settleResolve(code)
      }

      const listen = (host: string) =>
        new Promise<void>((resolveListen, rejectListen) => {
          const server = createServer(handleRequest)
          this.activeServers.push(server)

          server.once('listening', resolveListen)
          // Closing during bind must also release callers waiting on `ready`.
          server.once('close', () => {
            rejectListen(new OAuthServiceError(`OAuth callback server on ${host} closed before it started listening`))
          })
          server.once('error', (err: NodeJS.ErrnoException) => {
            this.activeServers = this.activeServers.filter((activeServer) => activeServer !== server)
            if (host === '::1' && err.code === 'EADDRNOTAVAIL') {
              resolveListen()
              server.close()
              return
            }
            rejectListen(
              new OAuthServiceError(
                `Failed to start OAuth callback server on ${host}:${this.config.port}: ${err.message}`,
                err
              )
            )
            server.close()
          })

          server.listen(this.config.port, host)
        })

      this.ready = Promise.all(this.config.hosts.map(listen)).then(() => undefined)
      void this.ready.catch(settleReject)

      const handleAbort = () => {
        settleReject(new OAuthServiceError('Sign-in timed out'))
      }
      if (signal.aborted) handleAbort()
      else signal.addEventListener('abort', handleAbort, { once: true })
    })
  }
}
