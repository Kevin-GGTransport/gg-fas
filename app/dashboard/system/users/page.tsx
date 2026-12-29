import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { UsersTable } from "./users-table"

export default async function UsersPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }
  // 页面级守卫：用户管理仅超级管理员
  if (session.user.role !== "SUPER_ADMIN") {
    redirect("/dashboard")
  }

  return (
    <DashboardLayout user={session.user}>
      <UsersTable currentUserId={session.user.id} />
    </DashboardLayout>
  )
}
