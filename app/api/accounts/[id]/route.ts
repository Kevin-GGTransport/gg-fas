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
import { accountUpdateSchema } from '@/lib/validations/account'
import prisma from '@/lib/prisma'

/**
 * 账户操作
 * PUT    /api/accounts/[id]（SUPER_ADMIN / ADMIN）
 * DELETE /api/accounts/[id]（被支出引用时 409 禁删）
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
    const accountId = Number(id)
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json({ error: '账户 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.account.findUnique({ where: { id: BigInt(accountId) } })
    if (!existing) {
      return NextResponse.json({ error: '账户不存在' }, { status: 404 })
    }

    // 4. Zod 校验（全字段可选）
    const body = await request.json().catch(() => null)
    const parsed = accountUpdateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 同类型同名查重（排除自身）
    if (data.name !== undefined && (data.account_type === undefined || data.account_type === existing.account_type)) {
      const duplicate = await prisma.account.findFirst({
        where: {
          account_type: data.account_type ?? existing.account_type,
          name: data.name,
          id: { not: BigInt(accountId) },
        },
      })
      if (duplicate) {
        return NextResponse.json({ error: '同类型下已存在同名账户' }, { status: 409 })
      }
    }

    // 5. 业务逻辑：组装更新数据
    const updateData: Record<string, unknown> = {}
    if (data.account_type !== undefined) updateData.account_type = data.account_type
    if (data.name !== undefined) updateData.name = data.name
    if (data.account_no !== undefined) updateData.account_no = data.account_no ?? null
    if (data.bank_name !== undefined) updateData.bank_name = data.bank_name ?? null
    if (data.currency !== undefined) updateData.currency = data.currency
    if (data.status !== undefined) updateData.status = data.status
    if (data.remark !== undefined) updateData.remark = data.remark ?? null
    await addSystemFields(updateData, authResult.user, false)

    const account = await prisma.account.update({
      where: { id: BigInt(accountId) },
      data: updateData as Prisma.accountUpdateInput,
    })

    // 6. 返回响应
    return NextResponse.json({ data: serializeBigInt(account), message: '账户更新成功' })
  } catch (error) {
    return handleError(error, '更新账户失败')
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
    const accountId = Number(id)
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json({ error: '账户 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.account.findUnique({ where: { id: BigInt(accountId) } })
    if (!existing) {
      return NextResponse.json({ error: '账户不存在' }, { status: 404 })
    }

    // 4. 业务逻辑：被支出引用时禁删（保留核算痕迹）
    const refCount = await prisma.expense_expense.count({
      where: { account_id: BigInt(accountId) },
    })
    if (refCount > 0) {
      return NextResponse.json(
        { error: `该账户已有 ${refCount} 笔支出记录，无法删除；可改为停用` },
        { status: 409 }
      )
    }

    await prisma.account.delete({ where: { id: BigInt(accountId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '账户删除成功' })
  } catch (error) {
    return handleError(error, '删除账户失败')
  }
}
