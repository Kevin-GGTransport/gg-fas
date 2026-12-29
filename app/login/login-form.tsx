"use client"

import { useState } from "react"
import { signIn, signOut } from "next-auth/react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, LogIn, Wallet } from "lucide-react"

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
      {/* 品牌面板：账页设计 —— 横格账线 + 红色账页边栏线 */}
      <div className="relative hidden overflow-hidden bg-primary lg:block">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "repeating-linear-gradient(to bottom, transparent 0px, transparent calc(2.5rem - 1px), rgba(255,255,255,0.10) calc(2.5rem - 1px), rgba(255,255,255,0.10) 2.5rem)",
          }}
        />
        <div className="absolute inset-y-0 left-10 w-px bg-destructive/60" />
        <div className="relative flex h-full flex-col justify-between p-12 pl-16 text-primary-foreground">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5" />
            <span className="font-mono text-sm tracking-widest">GNG-FAS</span>
          </div>
          <div className="space-y-4">
            <h1 className="text-4xl font-bold leading-tight tracking-wide">
              财务核算系统
            </h1>
            <p className="font-mono text-sm text-primary-foreground/70">
              收入 · 支出 · 类目 · 账户
            </p>
          </div>
          <p className="font-mono text-xs text-primary-foreground/50">
            收支两条线，一笔不漏。
          </p>
        </div>
      </div>

      {/* 登录表单 */}
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm space-y-8">
          {/* 移动端品牌标识 */}
          <div className="flex items-center gap-2 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Wallet className="h-4 w-4" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-semibold">gng-fas 财务核算系统</span>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight">登录</h2>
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
