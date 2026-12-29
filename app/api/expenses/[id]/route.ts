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
import { expenseUpdateSchema } from '@/lib/validations/expense'
import prisma from '@/lib/prisma'

const EXPENSE_INCLUDE = {
  category: { select: { id: true, name: true } },
  account: { select: { id: true, name: true, account_type: true } },
  bank_transactions: { select: { id: true } },
  card_transactions: { select: { id: true } },
} satisfies Prisma.expense_expenseInclude

/**
 * 支出记录操作
 * PUT    /api/expenses/[id]（SUPER_ADMIN / ADMIN）
 * DELETE /api/expenses/[id]（SUPER_ADMIN / ADMIN）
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
    const expenseId = Number(id)
    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      return NextResponse.json({ error: '支出 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.expense_expense.findUnique({
      where: { id: BigInt(expenseId) },
    })
    if (!existing) {
      return NextResponse.json({ error: '支出不存在' }, { status: 404 })
    }

    // 4. Zod 校验（全字段可选）
    const body = await request.json().catch(() => null)
    const parsed = expenseUpdateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 存在性检查：类目/账户（如传入）
    if (data.category_id != null) {
      const category = await prisma.category.findUnique({
        where: { id: BigInt(data.category_id) },
      })
      if (!category || category.status !== 'active' || category.category_type !== 'EXPENSE') {
        return NextResponse.json({ error: '支出类目不存在或已停用' }, { status: 400 })
      }
    }
    if (data.account_id != null) {
      const account = await prisma.account.findUnique({
        where: { id: BigInt(data.account_id) },
      })
      if (!account || account.status !== 'active') {
        return NextResponse.json({ error: '付款账户不存在或已停用' }, { status: 400 })
      }
    }

    // 5. 业务逻辑：组装更新数据
    const updateData: Record<string, unknown> = {}
    if (data.expense_date !== undefined) updateData.expense_date = new Date(data.expense_date)
    if (data.amount !== undefined) updateData.amount = data.amount
    if (data.currency !== undefined) updateData.currency = data.currency
    if (data.summary !== undefined) updateData.summary = data.summary ?? null
    if (data.remark !== undefined) updateData.remark = data.remark ?? null
    if (data.category_id !== undefined) {
      updateData.category_id = data.category_id == null ? null : BigInt(data.category_id)
    }
    if (data.account_id !== undefined) {
      updateData.account_id = data.account_id == null ? null : BigInt(data.account_id)
    }
    await addSystemFields(updateData, authResult.user, false)

    const expense = await prisma.expense_expense.update({
      where: { id: BigInt(expenseId) },
      data: updateData as Prisma.expense_expenseUpdateInput,
      include: EXPENSE_INCLUDE,
    })

    // 6. 返回响应
    return NextResponse.json({ data: serializeBigInt(expense), message: '支出更新成功' })
  } catch (error) {
    return handleError(error, '更新支出失败')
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
    const expenseId = Number(id)
    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      return NextResponse.json({ error: '支出 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.expense_expense.findUnique({
      where: { id: BigInt(expenseId) },
    })
    if (!existing) {
      return NextResponse.json({ error: '支出不存在' }, { status: 404 })
    }

    // 4. 业务逻辑：删除
    await prisma.expense_expense.delete({ where: { id: BigInt(expenseId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '支出删除成功' })
  } catch (error) {
    return handleError(error, '删除支出失败')
  }
}
