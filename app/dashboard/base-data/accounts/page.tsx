import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { AccountsTable } from "./accounts-table"

export default async function AccountsPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  return (
    <DashboardLayout user={session.user}>
      <AccountsTable />
    </DashboardLayout>
  )
}
