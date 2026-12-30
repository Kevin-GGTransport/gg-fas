<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# 项目记忆（Project Memory）

## Git / GitHub
- 远程仓库：https://github.com/Kevin-GGTransport/gg-fas.git（origin，主分支 master）
- GitHub 账号邮箱：15620636416@163.com
- GitHub 凭据已存入本机 macOS 钥匙串（git credential helper = osxkeychain），**绝不写入仓库文件或文档**
- 任何提交前必须确认 `.gitignore` 生效：`.env*` 一律不入库，仅 `.env.example` 模板例外

## 环境与数据库
- 本地开发：本地 PostgreSQL，连接串在 `.env`（已 gitignore）
- **线上环境：Neon PostgreSQL**（Serverless Postgres，us-west-2），完整连接串在 `.env.production`（已 gitignore，含 `sslmode=require&channel_binding=require`）
- 线上库已初始化（2026-12-30）：5 个迁移全部应用 + 种子数据（管理员 admin/admin123、只读 viewer/viewer123，上线后务必改密）
- 线上库操作命令：
  - 查迁移状态：`DATABASE_URL=（.env.production 里的值） pnpm prisma migrate status`
  - 部署迁移：`DATABASE_URL=（同上） pnpm prisma migrate deploy`
  - 写种子数据（幂等）：`node --env-file=.env.production --import tsx prisma/seed.ts`
- `.env.production` 已含生产 `AUTH_SECRET`；`NEXTAUTH_URL` 待确定线上域名后填写
- 密钥、数据库连接串、密码只能放在 `.env*`（gitignored）或部署平台的环境变量中，严禁提交到 Git、写入 README/AGENTS/CLAUDE 等文档
- Prisma 数据源：`prisma/schema.prisma` → `env("DATABASE_URL")`

## Vercel 部署
- 部署方式：Vercel 导入 GitHub 仓库 `Kevin-GGTransport/gg-fas`，框架自动识别 Next.js，构建命令走 package.json 的 `build`（`prisma generate && next build`），无需修改
- Vercel 环境变量（Settings → Environment Variables，勾选 Production + Preview）：
  1. `DATABASE_URL` = `.env.production` 中的 Neon 连接串
  2. `AUTH_SECRET` = `.env.production` 中的生产密钥
  3. `AUTH_URL` = 线上域名（可选；代码已设 `trustHost: true`，NextAuth v5 通常可自动识别，自定义域名时建议显式填写）
- 无需 `SEED_ADMIN_PASSWORD`（仅种子脚本用，线上库已初始化完成）
- 部署完成后用 admin/admin123 登录验证，上线后务必改密
- **Vercel 构建不跑 ERD 生成器**（构建机缺 Chrome 系统库 libnspr4 等，mermaid-cli 会失败）：`build` 与 `postinstall` 均为 `prisma generate --generator client`
- ERD 图仅本地手动生成：`pnpm db:erd`（走 `--generator erd`，需要本机可用 Chrome/Chromium）
