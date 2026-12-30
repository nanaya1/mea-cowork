import { useEffect, useState } from 'react'

import AppLogo from '@renderer/assets/images/logo.png'

type AuthErrorEvent = { error: string }

export default function ProfileBootstrapApp() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [oauthBusy, setOauthBusy] = useState(false)
  const [migrationNotice, setMigrationNotice] = useState(true)

  useEffect(() => {
    const listener = (_event: unknown, value: AuthErrorEvent | string) => {
      setError(typeof value === 'string' ? value : value.error)
      setBusy(false)
      setOauthBusy(false)
    }
    const off = window.electron.ipcRenderer.on('profile-bootstrap:auth-error', listener)
    return off
  }, [])

  const loginWithPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!identifier.trim() || !password) {
      setError('请输入用户名和密码')
      return
    }
    setBusy(true)
    setError('')
    try {
      await window.profileBootstrap.passwordLogin({ identifier: identifier.trim(), password })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '用户名或密码登录失败，请重试')
      setBusy(false)
    }
  }

  const loginWithOAuth = async () => {
    setOauthBusy(true)
    setError('')
    try {
      await window.profileBootstrap.enterpriseLogin()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '企业授权暂不可用，请使用用户名和密码登录')
      setOauthBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-6 text-[#1f2329]">
      <section className="w-full max-w-[860px] overflow-hidden rounded-3xl bg-white shadow-[0_18px_60px_rgba(31,35,41,0.12)] md:grid md:grid-cols-[1.05fr_0.95fr]">
        <div className="hidden bg-[#eef8f7] p-12 md:block">
          <img src={AppLogo} alt="MEA Cowork" className="mb-16 size-12 rounded-2xl" />
          <h1 className="text-4xl font-semibold leading-tight">企业协作空间</h1>
          <p className="mt-5 text-base leading-7 text-[#646a73]">使用企业账号安全访问知识库、技能和协作资源。</p>
        </div>
        <div className="p-8 md:p-12">
          <img src={AppLogo} alt="MEA Cowork" className="mb-8 size-10 rounded-xl md:hidden" />
          <h2 className="text-2xl font-semibold">登录企业账号</h2>
          {migrationNotice && (
            <div className="mt-4 rounded-xl bg-[#f3f7ff] px-4 py-3 text-sm leading-6 text-[#4b5870]">
              检测到旧版企业登录方式。推荐使用企业账号授权完成升级，原有知识库和本地数据不会受到影响。
              <button className="ml-2 underline" onClick={() => setMigrationNotice(false)}>
                知道了
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={oauthBusy || busy}
            onClick={() => void loginWithOAuth()}
            className="mt-6 h-11 w-full rounded-xl bg-[#17191c] font-medium text-white disabled:opacity-50">
            {oauthBusy ? '正在等待企业授权…' : '使用企业账号登录'}
          </button>
          <div className="my-6 flex items-center gap-3 text-xs text-[#8b9199]">
            <span className="h-px flex-1 bg-[#e5e7eb]" />
            或使用兼容方式
            <span className="h-px flex-1 bg-[#e5e7eb]" />
          </div>
          <form onSubmit={loginWithPassword} className="space-y-3">
            <input
              aria-label="用户名"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="用户名"
              autoComplete="username"
              className="h-11 w-full rounded-xl border border-[#dfe3e8] px-4 outline-none focus:border-[#17191c]"
            />
            <input
              aria-label="密码"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="密码"
              type="password"
              autoComplete="current-password"
              className="h-11 w-full rounded-xl border border-[#dfe3e8] px-4 outline-none focus:border-[#17191c]"
            />
            <button
              type="submit"
              disabled={busy || oauthBusy}
              className="h-11 w-full rounded-xl border border-[#17191c] font-medium disabled:opacity-50">
              {busy ? '正在登录…' : '使用用户名和密码登录'}
            </button>
          </form>
          {error && (
            <p role="alert" className="mt-4 text-sm text-[#c93636]">
              {error}
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
