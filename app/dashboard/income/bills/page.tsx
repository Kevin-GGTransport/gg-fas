import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { IncomeBillsTable } from "./bills-table"

export default async function IncomeBillsPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  return (
    <DashboardLayout user={session.user}>
      <IncomeBillsTable />
    </DashboardLayout>
  )
}
