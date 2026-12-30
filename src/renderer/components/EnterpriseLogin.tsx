import { useState } from 'react'

import { Button } from '@cherrystudio/ui'
import AppLogo from '@renderer/assets/images/logo.png'
import { ipcApi } from '@renderer/ipc'

export function EnterpriseLogin({ expired = false }: { expired?: boolean }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const oauth = async () => {
    setBusy(true)
    setError('')
    try {
      await ipcApi.request('enterprise.login.start')
    } catch (e) {
      setError(e instanceof Error ? e.message : '企业 OAuth 登录失败')
    } finally {
      setBusy(false)
    }
  }
  const passwordLogin = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await ipcApi.request('enterprise.login.password', { identifier: username, password })
    } catch (e) {
      setError(e instanceof Error ? e.message : '用户名密码登录失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="nodrag mx-auto flex w-full max-w-[520px] flex-col items-center px-8 py-10">
      <img src={AppLogo} alt="雪浪工匠 企业版" className="mb-6 size-16 rounded-xl" />
      <h1 className="text-center text-3xl font-bold">登录雪浪工匠 企业版</h1>
      {expired && <p className="mt-2 text-sm text-destructive">企业会话已失效，请重新登录</p>}
      <Button className="nodrag mt-8 h-12 w-full rounded-xl" disabled={busy} onClick={() => void oauth()}>
        {busy ? '正在打开企业授权…' : '使用企业账号登录'}
      </Button>
      <div className="my-5 text-sm text-muted-foreground">或使用兼容方式</div>
      <form className="flex w-full flex-col gap-3" onSubmit={(e) => void passwordLogin(e)}>
        <input
          aria-label="企业用户名"
          className="nodrag h-11 rounded-xl border bg-background px-4"
          placeholder="企业用户名"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          aria-label="企业密码"
          className="nodrag h-11 rounded-xl border bg-background px-4"
          placeholder="企业密码"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" variant="outline" className="nodrag h-11 rounded-xl" disabled={busy}>
          使用用户名和密码登录
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
