import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import {
  addSystemFields,
  handleValidationError,
  handleError,
  requireRole,
  serializeBigInt,
} from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import { categoryUpdateSchema } from '@/lib/validations/category'
import prisma from '@/lib/prisma'

/**
 * 条目操作（支持随时调整归属：改父条目）
 * PUT    /api/categories/[id]（SUPER_ADMIN / ADMIN；防环：父不能是自己或其后代）
 * DELETE /api/categories/[id]（有子条目或被账单/支出引用时 409 禁删）
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const { id } = await params
    const categoryId = Number(id)
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json({ error: '条目 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.category.findUnique({ where: { id: BigInt(categoryId) } })
    if (!existing) {
      return NextResponse.json({ error: '条目不存在' }, { status: 404 })
    }

    // 4. Zod 校验（全字段可选）
    const body = await request.json().catch(() => null)
    const parsed = categoryUpdateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 5. 业务逻辑：改类型时的校验（须与父、与现有子条目一致，避免破坏树一致性）
    if (data.category_type !== undefined && data.category_type !== existing.category_type) {
      const newType = data.category_type
      const effectiveParentId =
        data.parent_id !== undefined
          ? (data.parent_id != null ? BigInt(data.parent_id) : null)
          : existing.parent_id
      if (effectiveParentId != null) {
        const parent = await prisma.category.findUnique({ where: { id: effectiveParentId } })
        if (parent && parent.category_type !== newType) {
          return NextResponse.json(
            { error: '条目类型须与父条目一致' },
            { status: 400 }
          )
        }
      }
      const mismatchedChildren = await prisma.category.count({
        where: { parent_id: BigInt(categoryId), category_type: { not: newType } },
      })
      if (mismatchedChildren > 0) {
        return NextResponse.json(
          { error: `有 ${mismatchedChildren} 个子条目类型不一致，请先调整子条目` },
          { status: 400 }
        )
      }
    }

    // 改父时的校验（父存在、类型一致、防环）
    if (data.parent_id !== undefined && data.parent_id != null) {
      const parentId = BigInt(data.parent_id)
      if (parentId === BigInt(categoryId)) {
        return NextResponse.json({ error: '父条目不能是自身' }, { status: 400 })
      }
      const parent = await prisma.category.findUnique({ where: { id: parentId } })
      if (!parent) {
        return NextResponse.json({ error: '父条目不存在' }, { status: 400 })
      }
      const targetType = data.category_type ?? existing.category_type
      if (parent.category_type !== targetType) {
        return NextResponse.json({ error: '子条目类型须与父条目一致' }, { status: 400 })
      }
      // 防环：沿 parent 链向上找，若遇到自身说明新父是自己的后代
      const descendants = await collectDescendantIds(BigInt(categoryId))
      if (descendants.has(parentId)) {
        return NextResponse.json(
          { error: '不能把条目挂到自己的子条目下' },
          { status: 400 }
        )
      }
    }

    const updateData: Record<string, unknown> = {}
    if (data.code !== undefined) updateData.code = data.code || null
    if (data.name !== undefined) updateData.name = data.name
    if (data.category_type !== undefined) updateData.category_type = data.category_type
    if (data.parent_id !== undefined) {
      updateData.parent_id = data.parent_id == null ? null : BigInt(data.parent_id)
    }
    if (data.sort_order !== undefined) updateData.sort_order = data.sort_order
    if (data.status !== undefined) updateData.status = data.status
    if (data.remark !== undefined) updateData.remark = data.remark ?? null
    await addSystemFields(updateData, authResult.user, false)

    const category = await prisma.category.update({
      where: { id: BigInt(categoryId) },
      data: updateData as Prisma.categoryUpdateInput,
    })

    // 6. 返回响应
    return NextResponse.json({ data: serializeBigInt(category), message: '条目更新成功' })
  } catch (error) {
    return handleError(error, '更新条目失败')
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const { id } = await params
    const categoryId = Number(id)
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json({ error: '条目 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.category.findUnique({ where: { id: BigInt(categoryId) } })
    if (!existing) {
      return NextResponse.json({ error: '条目不存在' }, { status: 404 })
    }

    // 4. 业务逻辑：有子条目禁删（先删/迁移子条目）
    const childCount = await prisma.category.count({
      where: { parent_id: BigInt(categoryId) },
    })
    if (childCount > 0) {
      return NextResponse.json(
        { error: `该条目下有 ${childCount} 个子条目，请先删除或迁移子条目` },
        { status: 409 }
      )
    }

    // 被收入账单或支出记录引用禁删
    const [billRefCount, expenseRefCount] = await Promise.all([
      prisma.income_bill.count({ where: { category_id: BigInt(categoryId) } }),
      prisma.expense_expense.count({ where: { category_id: BigInt(categoryId) } }),
    ])
    if (billRefCount + expenseRefCount > 0) {
      return NextResponse.json(
        { error: `该条目已被 ${billRefCount + expenseRefCount} 笔账单/支出引用，无法删除；可改为停用` },
        { status: 409 }
      )
    }

    await prisma.category.delete({ where: { id: BigInt(categoryId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '条目删除成功' })
  } catch (error) {
    return handleError(error, '删除条目失败')
  }
}

/** 收集某条目的全部后代 ID（沿 children 链 BFS） */
async function collectDescendantIds(rootId: bigint): Promise<Set<bigint>> {
  const descendants = new Set<bigint>()
  let frontier: bigint[] = [rootId]
  while (frontier.length > 0) {
    const children = await prisma.category.findMany({
      where: { parent_id: { in: frontier } },
      select: { id: true },
    })
    frontier = []
    for (const child of children) {
      if (!descendants.has(child.id)) {
        descendants.add(child.id)
        frontier.push(child.id)
      }
    }
  }
  return descendants
}
