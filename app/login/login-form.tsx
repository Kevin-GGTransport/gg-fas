"use client"

import { useState } from "react"
import { signIn, signOut } from "next-auth/react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, LogIn } from "lucide-react"

interface LoginFormProps {
  callbackUrl?: string
}

export function LoginForm({ callbackUrl = "/dashboard" }: LoginFormProps) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const doSignIn = async () => {
    setError("")
    setLoading(true)

    try {
      // 先清掉可能存在的旧会话，避免新旧登录态叠加
      await signOut({ redirect: false })

      const result = await signIn("credentials", {
        username,
        password,
        redirect: false,
        callbackUrl,
      })

      if (result?.error || result?.ok !== true) {
        setError("用户名或密码错误，请重试")
        setLoading(false)
        return
      }

      window.location.href = callbackUrl
    } catch {
      setError("登录失败，请稍后重试")
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await doSignIn()
  }

  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[2fr_3fr]">
      {/* 封面：墨蓝账本封面 —— 朱栏线 + 横格账线 + 印章 */}
      <div className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:block">
        <div aria-hidden className="ledger-lines absolute inset-0 opacity-60" />
        <div aria-hidden className="ledger-spine absolute inset-0" />
        <div className="relative flex h-full flex-col justify-between p-12 pl-16">
          <div className="flex items-center gap-3">
            <div
              aria-hidden
              className="flex h-9 w-9 items-center justify-center rounded-[3px] bg-cinnabar font-serif text-[11px] font-bold tracking-widest text-cinnabar-foreground shadow-[inset_0_0_0_1.5px_oklch(0.985_0_0/0.35)]"
            >
              GNG
            </div>
            <span className="font-mono text-xs tracking-[0.25em] text-sidebar-foreground/70">
              GNG-FAS
            </span>
          </div>

          <div className="space-y-4">
            <h1 className="font-serif text-4xl font-bold leading-snug tracking-wide">
              财务核算系统
            </h1>
            <p className="max-w-md font-serif text-sm leading-relaxed text-sidebar-foreground/70">
              收入、支出、账户与条目，一册尽录。
            </p>
          </div>

          <div className="flex items-end justify-between">
            <p className="font-mono text-xs text-sidebar-foreground/50">
              收支两条线，一笔不漏。
            </p>
            {/* 朱文闲章：账实相符 */}
            <div
              aria-hidden
              className="seal grid h-24 w-24 grid-cols-2 place-items-center p-2 text-xl opacity-90"
            >
              <span>账</span>
              <span>实</span>
              <span>相</span>
              <span>符</span>
            </div>
          </div>
        </div>
      </div>

      {/* 账页：右侧纸页，左侧朱砂装订线 */}
      <div className="flex items-center justify-center border-l-2 border-cinnabar/70 bg-background px-4 py-12">
        <div className="fade-up w-full max-w-sm space-y-8">
          {/* 移动端品牌标识 */}
          <div className="flex items-center gap-3 lg:hidden">
            <div
              aria-hidden
              className="flex h-9 w-9 -rotate-2 items-center justify-center rounded-[3px] bg-cinnabar font-serif text-[11px] font-bold tracking-widest text-cinnabar-foreground"
            >
              GNG
            </div>
            <div className="flex flex-col leading-tight">
              <span className="font-mono text-[10px] tracking-[0.2em] text-muted-foreground">
                GNG-FAS
              </span>
              <span className="font-serif text-[15px] font-semibold">财务核算系统</span>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-semibold tracking-tight">登录</h2>
            <p className="text-sm text-muted-foreground">进入财务核算工作台</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <Alert variant="destructive" className="animate-in fade-in-50">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="username" className="text-sm font-medium">
                用户名
              </Label>
              <Input
                id="username"
                type="text"
                placeholder="请输入用户名"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                disabled={loading}
                autoComplete="username"
                className="h-11"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium">
                密码
              </Label>
              <Input
                id="password"
                type="password"
                placeholder="请输入密码"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                autoComplete="current-password"
                className="h-11"
              />
            </div>

            <Button type="submit" className="h-11 w-full text-base font-medium" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  登录中...
                </>
              ) : (
                <>
                  <LogIn className="mr-2 h-4 w-4" />
                  登录
                </>
              )}
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
