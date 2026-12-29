# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

# gng-fas 财务核算系统
## 技术栈

### 运行时 & 框架
- **Next.js 16**（App Router），Node.js 运行时（非 Edge）
- **Node.js** ≥ 18
- **TypeScript** `strict: true`，target ES2017，JSX `react-jsx`
- **模块系统**：ESM（`"type": "module"`）

### 前端
- **React 19.2** + React DOM 19.2
- **shadcn/ui**（new-york 风格，neutral 基础色）
- **Tailwind CSS v4**（`@tailwindcss/postcss` + `tw-animate-css`）
- **Radix UI**：avatar、checkbox、collapsible、dialog、dropdown-menu、label、popover、radio-group、scroll-area、select、separator、slot、tabs
- **TanStack React Table v8**（数据表格）
- **echarts 6**（图表/仪表盘可视化）
- **TipTap 2.9**（富文本编辑器）+ **cmdk**（命令面板）
- **React Hook Form v7** + **Zod v4**（表单与校验）
- **class-variance-authority** + **clsx** + **tailwind-merge**（样式工具）
- **lucide-react**（图标库）
- **Geist** + **Noto Sans SC**（字体）

### 后端 & API
- **NextAuth.js v5**（`next-auth@^5.0.0-beta.30`，Credentials Provider，JWT 策略）
- **@auth/prisma-adapter**
- **bcryptjs**（密码哈希）
- 自定义 `proxy.ts` 中间件进行路由保护

### 数据库
- **PostgreSQL**
- **Prisma v6**（ORM，`@prisma/client` + `prisma`）
- Prisma Migrate 管理迁移
- `prisma-erd-generator` 生成 ER 图

### 构建 & 工具
- **pnpm**（包管理器）
- **ESLint v9**（扁平化配置，`core-web-vitals` + TypeScript 规则）
- **tsc --noEmit**（类型检查）
- **tsx**（运行 TypeScript 脚本）
- **esbuild**（辅助构建）
- **pkg**（打包 Windows 可执行文件）
- **PostCSS** + `@tailwindcss/postcss`
- Webpack（Next.js 构建器，强制 `@react-pdf/pdfkit` 使用 Node 版本）
- `@mermaid-js/mermaid-cli`（图表生成）
- Playwright（devDependency，浏览器自动化）
## 代码规范

### 一、TypeScript

| 规则 | 说明 |
|------|------|
| **禁止 `any`** | ESLint `no-explicit-any: error`，tsc `strict: true` 双重约束。确需动态类型时用 `unknown` + 类型守卫 |
| **优先使用 Prisma 类型** | `Prisma.OrderWhereInput`、`Prisma.CustomerUpdateInput` 等，不用手写接口 |
| **Zod 推断类型** | `type XxxInput = z.infer<typeof xxxSchema>`，不重复定义 |
| **BigInt 必须序列化** | API 返回前调用 `serializeBigInt()`，BigInt 比较统一转 `String()` |
| **导入顺序** | 第三方库 → `@/auth` → `@/lib/api/helpers` → `@/lib/validations` → `@/lib/prisma` → `@/components` → 相对导入 |
| **路径别名** | 始终用 `@/` 别名，不用 `../../` 相对路径跨目录引用 |

### 二、Next.js / React

| 规则 | 说明 |
|------|------|
| **页面是 async Server Component** | `export default async function PageName() { ... }` |
| **客户端组件声明 `"use client"`** | 文件第一行，props 用显式 interface 定义 |
| **params/searchParams 必须 await** | Next.js 15+：`const p = await params`，类型声明为 `Promise<{...}>` |
| **页面结构固定** | `auth()` 检查 → `redirect("/login")` → `<DashboardLayout user={session.user}>` 包裹 → 客户端组件 |
| **布局** | 用 `<DashboardLayout>` 组件包裹，不用 Next.js layout group |
| **Toast 通知** | 用 `sonner` 的 `toast.success()` / `toast.error()` |

### 三、API 路由

| 规则 | 说明 |
|------|------|
| **6 步标准结构** | 权限检查 → 解析参数 → 存在性检查 → Zod 校验 → 业务逻辑 → 返回响应 |
| **方法命名** | `export async function GET/POST/PUT/DELETE` 或 `export const GET = createListHandler(config)` |
| **校验用 safeParse** | 不用 `.parse()`（抛异常导致 500），用 `.safeParse()` + `handleValidationError()` |
| **响应格式** | 成功 `{ data, message }`，失败 `{ error }`，带正确 HTTP 状态码 |
| **系统字段** | 用 `addSystemFields(data, user, isCreate)` 自动填充 created_by/updated_by |
| **Prisma 错误码** | P2002 → 409，P2003 → 409，P2025 → 404 |
| **事务** | 多表写入用 `prisma.$transaction(async (tx) => { ... })` |

### 四、Prisma 数据库

| 规则 | 说明 |
|------|------|
| **禁止 `$queryRawUnsafe` + 字符串拼接** | 防 SQL 注入。用 `$queryRaw` tagged template 自动参数化 |
| **批量操作用 `createMany`/`updateMany`** | 禁止 `for` 循环逐行 `create()` / `update()` |
| **关联查询用 `include`** | 避免 N+1：先 `findMany({ include: {...} })`，不在循环中查询 |
| **客户端单例** | 始终从 `@/lib/prisma` 导入（已实现 globalThis 缓存单例） |
| **命名** | 模型名 snake_case（匹配数据库表），字段名 snake_case |

### 五、Zod 校验

| 规则 | 说明 |
|------|------|
| **每实体两个 schema** | `xxxCreateSchema`（必填字段）+ `xxxUpdateSchema`（`.partial()` 全可选） |
| **文件命名** | `lib/validations/<entity>.ts`（单数），如 `customer.ts` |
| **错误消息用中文** | `z.string().min(1, '客户代码不能为空')` |
| **可选可空** | `z.number().optional().nullable()` 用于可清空字段 |
| **条件校验** | 用 `.refine()` 或 `.superRefine()` |

### 六、Tailwind CSS / shadcn/ui

| 规则 | 说明 |
|------|------|
| **类名合并用 `cn()`** | `import { cn } from '@/lib/utils'`，内部是 `clsx` + `tailwind-merge` |
| **组件变体用 `cva`** | `class-variance-authority` 定义 variant/size |
| **shadcn 组件路径** | 统一从 `@/components/ui/<name>` 导入 |
| **颜色用 CSS 变量** | `bg-primary`、`text-muted-foreground`，不改硬编码色值 |
| **主题变量** | 全局配色在 `app/globals.css` 的 `:root` / `.dark` 块中定义 |