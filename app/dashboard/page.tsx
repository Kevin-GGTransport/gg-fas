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
      <Card className="fade-up overflow-hidden">
        {/* 今日账页：横格账线 + 朱砂边栏线 + 印章 */}
        <div className="ledger-lines relative bg-card px-6 py-10 pl-10 sm:px-8 sm:pl-12">
          <div aria-hidden className="ledger-spine absolute inset-0" />
          <div className="relative flex items-start justify-between gap-6">
            <div className="space-y-2">
              <p className="font-mono text-xs tracking-[0.25em] text-cinnabar">GNG-FAS 工作台</p>
              <h1 className="font-serif text-2xl font-bold tracking-wide">
                {session.user.name || session.user.username}，开始今天的核算
              </h1>
            </div>
            {/* 朱文闲章：账实相符 */}
            <div
              aria-hidden
              className="seal hidden h-20 w-20 grid-cols-2 place-items-center p-1.5 text-base opacity-90 sm:grid"
            >
              <span>账</span>
              <span>实</span>
              <span>相</span>
              <span>符</span>
            </div>
          </div>
        </div>
        <CardContent className="total-rule flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            收入账单与支出核算已就绪：收支记账、条目树、账户、客户、用户权限分配。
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
