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
import { incomeBillUpdateSchema } from '@/lib/validations/income-bill'
import prisma from '@/lib/prisma'

const BILL_INCLUDE = {
  customer: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
} satisfies Prisma.income_billInclude

/**
 * 收入账单详情操作
 * PUT    /api/income-bills/[id]（SUPER_ADMIN / ADMIN）
 * DELETE /api/income-bills/[id]（SUPER_ADMIN / ADMIN）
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
    const billId = Number(id)
    if (!Number.isInteger(billId) || billId <= 0) {
      return NextResponse.json({ error: '账单 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.income_bill.findUnique({ where: { id: BigInt(billId) } })
    if (!existing) {
      return NextResponse.json({ error: '账单不存在' }, { status: 404 })
    }

    // 4. Zod 校验（全字段可选）
    const body = await request.json().catch(() => null)
    const parsed = incomeBillUpdateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 存在性检查：条目/客户（如传入）
    if (data.category_id != null) {
      const category = await prisma.category.findUnique({
        where: { id: BigInt(data.category_id) },
      })
      if (!category || category.status !== 'active' || category.category_type !== 'INCOME') {
        return NextResponse.json({ error: '收入条目不存在或已停用' }, { status: 400 })
      }
    }
    if (data.customer_id != null) {
      const customer = await prisma.customer.findUnique({
        where: { id: BigInt(data.customer_id) },
      })
      if (!customer || customer.status !== 'active') {
        return NextResponse.json({ error: '客户不存在或已停用' }, { status: 400 })
      }
    }

    // 5. 业务逻辑：组装更新数据（未传字段不动；可空字段支持显式清空）
    const updateData: Record<string, unknown> = {}
    if (data.bill_date !== undefined) updateData.bill_date = new Date(data.bill_date)
    if (data.amount !== undefined) updateData.amount = data.amount
    if (data.currency !== undefined) updateData.currency = data.currency
    if (data.summary !== undefined) updateData.summary = data.summary ?? null
    if (data.remark !== undefined) updateData.remark = data.remark ?? null
    if (data.receipt_status !== undefined) updateData.receipt_status = data.receipt_status
    if (data.category_id !== undefined) {
      updateData.category_id = data.category_id == null ? null : BigInt(data.category_id)
    }
    if (data.customer_id !== undefined) {
      updateData.customer_id = data.customer_id == null ? null : BigInt(data.customer_id)
    }
    await addSystemFields(updateData, authResult.user, false)

    const bill = await prisma.income_bill.update({
      where: { id: BigInt(billId) },
      data: updateData as Prisma.income_billUpdateInput,
      include: BILL_INCLUDE,
    })

    // 6. 返回响应
    return NextResponse.json({ data: serializeBigInt(bill), message: '账单更新成功' })
  } catch (error) {
    return handleError(error, '更新账单失败')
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
    const billId = Number(id)
    if (!Number.isInteger(billId) || billId <= 0) {
      return NextResponse.json({ error: '账单 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.income_bill.findUnique({ where: { id: BigInt(billId) } })
    if (!existing) {
      return NextResponse.json({ error: '账单不存在' }, { status: 404 })
    }

    // 4. 业务逻辑：删除
    await prisma.income_bill.delete({ where: { id: BigInt(billId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '账单删除成功' })
  } catch (error) {
    return handleError(error, '删除账单失败')
  }
}
