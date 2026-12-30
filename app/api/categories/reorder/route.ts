import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import {
  addSystemFields,
  handleValidationError,
  handleError,
  requireRole,
} from "@/lib/api/helpers"
import { WRITE_ROLES } from "@/lib/auth/permissions"
import { categoryReorderSchema } from "@/lib/validations/category"
import prisma from "@/lib/prisma"

/**
 * 批量调整条目层级 / 顺序（拖拽保存）
 * POST /api/categories/reorder（SUPER_ADMIN / ADMIN）
 * body: { items: [{ id, parent_id, sort_order }] }
 * 事务内逐行更新；提交后整体防环 + 父子类型一致校验
 */
export async function POST(request: NextRequest) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const body = await request.json().catch(() => null)

    // 3. Zod 校验
    const parsed = categoryReorderSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const items = parsed.data.items

    // 4. 读全量条目，在内存里应用变更后做整体校验（防环 / 类型一致）
    const all = await prisma.category.findMany({
      select: { id: true, parent_id: true, category_type: true },
    })
    const byId = new Map(all.map((c) => [c.id, c]))
    const nextParent = new Map<bigint, bigint | null>()
    for (const c of all) nextParent.set(c.id, c.parent_id)

    for (const item of items) {
      const id = BigInt(item.id)
      if (!byId.has(id)) {
        return NextResponse.json({ error: `条目 ${item.id} 不存在` }, { status: 404 })
      }
      const newParentId = item.parent_id != null ? BigInt(item.parent_id) : null
      if (newParentId != null && !byId.has(newParentId)) {
        return NextResponse.json(
          { error: `父条目 ${item.parent_id} 不存在` },
          { status: 400 }
        )
      }
      if (newParentId != null) {
        if (newParentId === id) {
          return NextResponse.json({ error: "父条目不能是自身" }, { status: 400 })
        }
        if (byId.get(newParentId)!.category_type !== byId.get(id)!.category_type) {
          return NextResponse.json(
            { error: "子条目类型须与父条目一致" },
            { status: 400 }
          )
        }
      }
      nextParent.set(id, newParentId)
    }

    // 防环：沿 parent 链向上走，重复即成环
    for (const start of nextParent.keys()) {
      const seen = new Set<bigint>()
      let current: bigint | null = start
      let depth = 0
      while (current != null) {
        if (seen.has(current)) {
          return NextResponse.json(
            { error: "调整后存在循环归属，请检查拖拽结果" },
            { status: 400 }
          )
        }
        seen.add(current)
        depth += 1
        if (depth > 1000) break // 数据异常兜底，避免死循环
        current = nextParent.get(current) ?? null
      }
    }

    // 5. 事务内逐行更新
    await prisma.$transaction(async (tx) => {
      for (const item of items) {
        const updateData: Record<string, unknown> = {
          parent_id: item.parent_id != null ? BigInt(item.parent_id) : null,
          sort_order: item.sort_order,
        }
        await addSystemFields(updateData, authResult.user, false)
        await tx.category.update({
          where: { id: BigInt(item.id) },
          data: updateData as Prisma.categoryUpdateInput,
        })
      }
    })

    // 6. 返回响应
    return NextResponse.json({ message: "条目顺序已保存" })
  } catch (error) {
    return handleError(error, "保存条目顺序失败")
  }
}
