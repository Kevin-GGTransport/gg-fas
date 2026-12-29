import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowRight, Wallet } from "lucide-react"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export default async function DashboardPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  return (
    <DashboardLayout user={session.user}>
      <Card className="overflow-hidden">
        {/* 欢迎横幅：账页横线 + 红色边栏线（与登录页同一设计语言） */}
        <div className="relative bg-primary px-6 py-10 pl-10 text-primary-foreground">
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                "repeating-linear-gradient(to bottom, transparent 0px, transparent calc(2rem - 1px), rgba(255,255,255,0.10) calc(2rem - 1px), rgba(255,255,255,0.10) 2rem)",
            }}
          />
          <div className="absolute inset-y-0 left-4 w-px bg-destructive/60" />
          <div className="relative space-y-2">
            <p className="font-mono text-xs tracking-widest text-primary-foreground/70">
              GNG-FAS · 工作台
            </p>
            <h1 className="text-2xl font-bold tracking-wide">
              {session.user.name || session.user.username}，开始今天的核算
            </h1>
          </div>
        </div>
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            收入账单与支出核算已就绪：收支记账、类目树、账户、客户、用户权限分配。
          </p>
          <Button asChild className="shrink-0">
            <Link href="/dashboard/income/bills">
              <Wallet className="mr-2 h-4 w-4" />
              进入收入账单
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </DashboardLayout>
  )
}
