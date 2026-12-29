import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { TransactionsTable } from "./transactions-table"

export default async function BankTransactionsPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  return (
    <DashboardLayout user={session.user}>
      <TransactionsTable />
    </DashboardLayout>
  )
}
