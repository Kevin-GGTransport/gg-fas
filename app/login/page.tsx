import { LoginForm } from "./login-form"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>
}) {
  const p = await searchParams
  const raw = p.callbackUrl
  const callbackUrl = Array.isArray(raw) ? raw[0] : raw

  return <LoginForm callbackUrl={callbackUrl || "/dashboard"} />
}
