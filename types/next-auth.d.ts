import "next-auth"
import "next-auth/jwt"

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      name?: string | null
      email?: string | null
      username?: string
      /** 用户角色（SUPER_ADMIN / ADMIN / VIEWER），见 lib/auth/permissions.ts */
      role?: string
    }
  }

  interface User {
    id: string
    username?: string
    role?: string
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string
    username?: string
    role?: string
    name?: string
  }
}
