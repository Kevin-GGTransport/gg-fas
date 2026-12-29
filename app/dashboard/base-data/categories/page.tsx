import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { DashboardLayout } from "@/components/dashboard-layout"
import { CategoryManager } from "./category-manager"

export default async function CategoriesPage() {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  return (
    <DashboardLayout user={session.user}>
      <CategoryManager />
    </DashboardLayout>
  )
}
