"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import {
  ChevronRight,
  CreditCard,
  Database,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  Settings,
  Wallet,
  type LucideIcon,
} from "lucide-react"
import { can, type PermissionModule } from "@/lib/auth/permissions"
import { cn } from "@/lib/utils"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar"

interface NavItem {
  title: string
  url: string
  module: PermissionModule
}

interface NavGroup {
  title: string
  icon: LucideIcon
  module: PermissionModule
  /** 单叶子组直接跳转（如工作台），不折叠 */
  directUrl?: string
  children?: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "工作台",
    icon: LayoutDashboard,
    module: "dashboard",
    directUrl: "/dashboard",
  },
  {
    title: "收入",
    icon: Wallet,
    module: "income",
    children: [{ title: "收入账单", url: "/dashboard/income/bills", module: "income-bills" }],
  },
  {
    title: "支出",
    icon: ReceiptText,
    module: "expense",
    children: [
      { title: "支出记录", url: "/dashboard/expense/records", module: "expense" },
      { title: "银行卡账单", url: "/dashboard/expense/bank-transactions", module: "expense" },
      { title: "信用卡账单", url: "/dashboard/expense/card-transactions", module: "expense" },
    ],
  },
  {
    title: "基础数据",
    icon: Database,
    module: "base-data",
    children: [
      { title: "条目管理", url: "/dashboard/base-data/categories", module: "base-data" },
      { title: "客户管理", url: "/dashboard/base-data/customers", module: "base-data" },
      { title: "账户管理", url: "/dashboard/base-data/accounts", module: "base-data" },
    ],
  },
  {
    title: "系统",
    icon: Settings,
    module: "user-management",
    children: [{ title: "用户管理", url: "/dashboard/system/users", module: "user-management" }],
  },
]

interface AppSidebarProps {
  user: {
    name?: string | null
    username?: string | null
    role?: string | null
  }
}

/** 当前路由命中的分组标题（初始展开与路由同步用；工作台直达页返回 null） */
const activeGroupTitle = (pathname: string): string | null => {
  const hit = NAV_GROUPS.find(
    (g) =>
      g.directUrl == null &&
      g.children?.some((c) => pathname === c.url || pathname.startsWith(`${c.url}/`))
  )
  return hit?.title ?? null
}

/** 当前项的朱砂侧标：账页红栏线在导航上的回声 */
const ACTIVE_MARKER =
  "relative after:absolute after:inset-y-1 after:start-0 after:w-[3px] after:rounded-full after:bg-cinnabar data-[active=true]:after:content-['']"

export function AppSidebar({ user }: AppSidebarProps) {
  const pathname = usePathname()

  const isActive = (url: string) => pathname === url || pathname.startsWith(`${url}/`)

  // 手风琴：一次只展开一组；初始只展开当前页所在组
  const [openGroup, setOpenGroup] = useState<string | null>(() => activeGroupTitle(pathname))

  // 路由切换后自动展开目标分组（其余收起）；直达页（工作台）保持现状
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 路由变化同步展开当前分组，属预期级联
    setOpenGroup((prev) => activeGroupTitle(pathname) ?? prev)
  }, [pathname])

  // collapsible="icon"：桌面端收起为图标栏（trigger 再点展开）；移动端自动切换为抽屉
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        {/* 封面印章 + 账房字号 */}
        <div className="flex items-center gap-3 px-2 py-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <div
            aria-hidden
            className="flex h-9 w-9 shrink-0 -rotate-2 items-center justify-center rounded-[3px] bg-cinnabar font-serif text-[11px] font-bold tracking-widest text-cinnabar-foreground shadow-[inset_0_0_0_1.5px_oklch(0.985_0_0/0.35)]"
          >
            GNG
          </div>
          <div className="flex flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="font-mono text-[10px] tracking-[0.2em] text-sidebar-foreground/60">
              GNG-FAS
            </span>
            <span className="font-serif text-[15px] font-semibold text-sidebar-foreground">
              财务核算系统
            </span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_GROUPS.map((group) => {
                // 按角色过滤子项；全部不可见则整组隐藏
                const visibleChildren = (group.children ?? []).filter((c) =>
                  can(user.role, c.module, "read")
                )
                if (!group.directUrl && visibleChildren.length === 0) return null
                if (!can(user.role, group.module, "read")) return null

                // 单叶子组：直接跳转，不折叠
                if (group.directUrl) {
                  return (
                    <SidebarMenuItem key={group.title}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive(group.directUrl)}
                        tooltip="工作台"
                        className={cn(ACTIVE_MARKER, "font-serif")}
                      >
                        <Link href={group.directUrl}>
                          <group.icon />
                          <span>{group.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                }

                // shadcn 官方折叠分组：Collapsible + SidebarMenuSub
                return (
                  <Collapsible
                    key={group.title}
                    open={openGroup === group.title}
                    onOpenChange={(open) => setOpenGroup(open ? group.title : null)}
                    className="group/collapsible"
                  >
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton tooltip={group.title} className="font-serif">
                          <group.icon />
                          <span>{group.title}</span>
                          <ChevronRight className="ml-auto transition-transform duration-(--motion-base) ease-(--ease-enter) group-data-[state=open]/collapsible:rotate-90" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {visibleChildren.map((child) => (
                            <SidebarMenuSubItem key={child.title}>
                              <SidebarMenuSubButton
                                asChild
                                isActive={isActive(child.url)}
                                className={ACTIVE_MARKER}
                              >
                                <Link href={child.url}>
                                  <span>{child.title}</span>
                                </Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="total-rule mb-1 opacity-60 group-data-[collapsible=icon]:hidden" />
        <p className="px-2 font-mono text-[10px] text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden">
          v0.1.0
        </p>
      </SidebarFooter>
    </Sidebar>
  )
}
