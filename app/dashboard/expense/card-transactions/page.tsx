import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { CardTransactionsTable } from "./card-transactions-table"

export default async function CardTransactionsPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  return (
    <DashboardLayout user={session.user}>
      <CardTransactionsTable />
    </DashboardLayout>
  )
}
