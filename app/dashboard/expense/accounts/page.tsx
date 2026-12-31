import { redirect } from "next/navigation"

/** 兼容历史路径：账户管理已归入基础数据 */
export default function LegacyAccountsPage() {
  redirect("/dashboard/base-data/accounts")
}
