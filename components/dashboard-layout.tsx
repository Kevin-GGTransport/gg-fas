"use client"

import * as React from "react"
import { createContext, useContext } from "react"
import { signOut } from "next-auth/react"
import { usePathname } from "next/navigation"
import { LogOut } from "lucide-react"
import { AppSidebar } from "@/components/app-sidebar"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { ROLE_LABELS } from "@/lib/auth/permissions"

// ─── User Context（供表格等客户端组件读取当前用户角色，控制写操作显隐）──

interface CurrentUser {
  name?: string | null
  username?: string | null
  role?: string | null
}

const UserContext = createContext<CurrentUser>({})

/** 在 DashboardLayout 子树中获取当前登录用户 */
export function useCurrentUser(): CurrentUser {
  return useContext(UserContext)
}

interface DashboardLayoutProps {
  children: React.ReactNode
  user: CurrentUser
}

export function DashboardLayout({ children, user }: DashboardLayoutProps) {
  const pathname = usePathname()

  const handleSignOut = async () => {
    // signOut(redirect:true) 会直接跳转，这里手动控制跳转时机
    await signOut({ redirect: false })
    window.location.href = "/login"
  }

  return (
    <SidebarProvider defaultOpen={true} className="min-h-0 h-dvh overflow-hidden">
      <div className="flex h-dvh min-h-0 w-full overflow-hidden">
        <AppSidebar user={user} />
        {/* 朱砂装订线：账本封面与账页之间的那根红线 */}
        <div aria-hidden className="hidden w-[2px] shrink-0 bg-cinnabar/80 md:block" />
        <SidebarInset className="min-h-0 min-w-0">
          {/* 顶部导航栏 */}
          <header
            aria-label="系统导航"
            className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4"
          >
            <div className="flex flex-1 items-center gap-4">
              <SidebarTrigger className="-ml-1" />
              <div className="hidden items-center gap-2.5 md:flex">
                <span aria-hidden className="h-3.5 w-[3px] rounded-full bg-cinnabar/80" />
                <h1 className="font-serif text-[15px] font-semibold tracking-tight text-foreground">
                  {getPageTitle(pathname)}
                </h1>
              </div>
            </div>

            {/* 右侧：用户信息和退出 */}
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 sm:flex">
                <Avatar className="h-8 w-8 rounded-[4px]">
                  <AvatarFallback className="rounded-[4px] border border-cinnabar/40 bg-cinnabar/10 font-serif text-xs font-semibold text-cinnabar">
                    {user.name?.[0]?.toUpperCase() || user.username?.[0]?.toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-col">
                  <span className="text-sm font-medium leading-tight">
                    {user.name || user.username}
                  </span>
                  {user.role && (
                    <Badge variant="secondary" className="mt-0.5 w-fit text-xs">
                      {ROLE_LABELS[user.role] ?? user.role}
                    </Badge>
                  )}
                </div>
              </div>

              <Button
                variant="ghost"
                size="icon"
                onClick={handleSignOut}
                title="退出登录"
                aria-label="退出登录"
                className="hover:bg-destructive/10 dark:hover:bg-destructive/20"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </header>

          {/* 页面内容 */}
          <main data-dashboard-content className="min-h-0 flex-1 overflow-auto">
            <div className="w-full px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pt-6 lg:px-8">
              <UserContext.Provider value={user}>{children}</UserContext.Provider>
            </div>
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}

// ─── 页面标题映射 ──────────────────────────────────────

function getPageTitle(pathname: string): string {
  const titleMap: Record<string, string> = {
    "/dashboard": "工作台",
    "/dashboard/income/bills": "收入账单",
    "/dashboard/expense/records": "支出记录",
    "/dashboard/expense/bank-transactions": "银行卡账单",
    "/dashboard/expense/card-transactions": "信用卡账单",
    "/dashboard/base-data/categories": "条目管理",
    "/dashboard/base-data/customers": "客户管理",
    "/dashboard/base-data/accounts": "账户管理",
    "/dashboard/system/users": "用户管理",
  }

  if (titleMap[pathname]) return titleMap[pathname]

  for (const [path, title] of Object.entries(titleMap)) {
    if (pathname.startsWith(path)) return title
  }

  return "页面"
}
