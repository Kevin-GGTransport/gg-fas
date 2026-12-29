import type { NextAuthConfig } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import bcrypt from "bcryptjs"

export const authConfig = {
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60, // 7 days（安全考虑，缩短过期时间）
    updateAge: 4 * 60 * 60, // 4 hours（频繁活动用户自动续期）
  },
  cookies: {
    sessionToken: {
      name: `next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        // 在 localhost (HTTP) 上设置为 false，在生产环境 (HTTPS) 上设置为 true
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.username = user.username
        token.role = user.role
        token.name = user.name || user.username || user.id || ""
        return token
      }
      return token
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id ? String(token.id) : ""
        session.user.username = token.username ? String(token.username) : undefined
        session.user.role = token.role ? String(token.role) : undefined
        session.user.name = token.name ? String(token.name) : (token.username ? String(token.username) : undefined)
      }

      return session
    },
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        username: { label: "用户名", type: "text" },
        password: { label: "密码", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) {
          return null
        }

        try {
          // 动态引入 Prisma（保持 auth 配置可被 proxy 引用而不静态拖入 @prisma/client）
          const { default: prisma } = await import("@/lib/prisma")
          const user = await prisma.users.findUnique({
            where: {
              username: credentials.username as string,
            },
            select: {
              id: true,
              username: true,
              password_hash: true,
              full_name: true,
              role: true,
              status: true,
            },
          })

          if (!user || user.status !== "active") {
            return null
          }

          const passwordsMatch = await bcrypt.compare(
            credentials.password as string,
            user.password_hash
          )

          if (!passwordsMatch) {
            return null
          }

          return {
            id: user.id.toString(),
            name: user.full_name || user.username,
            username: user.username,
            role: user.role,
          }
        } catch (error) {
          console.error("[Auth] 认证异常:", error)
          return null
        }
      },
    }),
  ],
  trustHost: true,
} satisfies NextAuthConfig
