"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowDownUp,
  CreditCard,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  Shapes,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react"
import { can, type PermissionModule } from "@/lib/auth/permissions"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

interface NavItem {
  title: string
  url?: string
  icon: LucideIcon
  module: PermissionModule
  /** 占位菜单：本轮未实现，禁止点击 */
  disabled?: boolean
}

interface NavGroup {
  label: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "总览",
    items: [{ title: "工作台", url: "/dashboard", icon: LayoutDashboard, module: "dashboard" }],
  },
  {
    label: "收入",
    items: [
      { title: "收入账单", url: "/dashboard/income/bills", icon: Wallet, module: "income-bills" },
    ],
  },
  {
    label: "支出",
    items: [
      { title: "支出记录", url: "/dashboard/expense/records", icon: ReceiptText, module: "expense" },
      { title: "银行卡账单", url: "/dashboard/expense/bank-transactions", icon: ArrowDownUp, module: "expense" },
      { title: "信用卡/油卡账单", url: "/dashboard/expense/card-transactions", icon: CreditCard, module: "expense" },
      { title: "账户管理", url: "/dashboard/expense/accounts", icon: Landmark, module: "expense" },
    ],
  },
  {
    label: "基础数据",
    items: [
      { title: "类目管理", url: "/dashboard/base-data/categories", icon: Shapes, module: "base-data" },
      { title: "客户管理", url: "/dashboard/base-data/customers", icon: Users, module: "base-data" },
    ],
  },
  {
    label: "系统",
    items: [{ title: "用户管理", url: "/dashboard/system/users", icon: UserCog, module: "user-management" }],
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
        {NAV_GROUPS.map((group) => {
          // 按角色过滤菜单显隐（如 VIEWER 看不到系统组）
          const visibleItems = group.items.filter((item) => can(user.role, item.module, "read"))
          if (visibleItems.length === 0) return null
          return (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visibleItems.map((item) => {
                    const active = item.url
                      ? pathname === item.url || pathname.startsWith(`${item.url}/`)
                      : false
                    return (
                      <SidebarMenuItem key={item.title}>
                        {item.disabled ? (
                          <SidebarMenuButton disabled>
                            <item.icon />
                            <span>{item.title}</span>
                            <span className="ml-auto text-[10px] text-muted-foreground/70">
                              待开放
                            </span>
                          </SidebarMenuButton>
                        ) : item.url ? (
                          <SidebarMenuButton asChild isActive={active}>
                            <Link href={item.url}>
                              <item.icon />
                              <span>{item.title}</span>
                            </Link>
                          </SidebarMenuButton>
                        ) : null}
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )
        })}
      </SidebarContent>
      <SidebarFooter>
        <p className="px-2 font-mono text-[10px] text-muted-foreground/60">v0.1.0</p>
      </SidebarFooter>
    </Sidebar>
  )
}
