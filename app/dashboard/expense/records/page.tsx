import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { ExpenseTable } from "./expense-table"

export default async function ExpenseRecordsPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  return (
    <DashboardLayout user={session.user}>
      <ExpenseTable />
    </DashboardLayout>
  )
}
