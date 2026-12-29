"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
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
      { title: "信用卡/油卡账单", url: "/dashboard/expense/card-transactions", module: "expense" },
      { title: "账户管理", url: "/dashboard/expense/accounts", module: "expense" },
    ],
  },
  {
    title: "基础数据",
    icon: Database,
    module: "base-data",
    children: [
      { title: "类目管理", url: "/dashboard/base-data/categories", module: "base-data" },
      { title: "客户管理", url: "/dashboard/base-data/customers", module: "base-data" },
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

export function AppSidebar({ user }: AppSidebarProps) {
  const pathname = usePathname()

  const isActive = (url: string) => pathname === url || pathname.startsWith(`${url}/`)

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Wallet className="h-4 w-4" />
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold">gng-fas</span>
            <span className="text-xs text-muted-foreground">财务核算系统</span>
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
                      <SidebarMenuButton asChild isActive={isActive(group.directUrl)}>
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
                  <Collapsible key={group.title} defaultOpen className="group/collapsible">
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton tooltip={group.title}>
                          <group.icon />
                          <span>{group.title}</span>
                          <ChevronRight className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {visibleChildren.map((child) => (
                            <SidebarMenuSubItem key={child.title}>
                              <SidebarMenuSubButton asChild isActive={isActive(child.url)}>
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
        <p className="px-2 font-mono text-[10px] text-muted-foreground/60">v0.1.0</p>
      </SidebarFooter>
    </Sidebar>
  )
}
