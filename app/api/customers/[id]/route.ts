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
import { customerUpdateSchema } from '@/lib/validations/customer'
import prisma from '@/lib/prisma'

/**
 * 客户操作
 * PUT    /api/customers/[id]（SUPER_ADMIN / ADMIN）
 * DELETE /api/customers/[id]（被收入账单引用时 409 禁删）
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
    const customerId = Number(id)
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return NextResponse.json({ error: '客户 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.customer.findUnique({ where: { id: BigInt(customerId) } })
    if (!existing) {
      return NextResponse.json({ error: '客户不存在' }, { status: 404 })
    }

    // 4. Zod 校验（全字段可选）
    const body = await request.json().catch(() => null)
    const parsed = customerUpdateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // code 查重（排除自身）
    if (data.code !== undefined && data.code !== existing.code) {
      const duplicate = await prisma.customer.findUnique({ where: { code: data.code } })
      if (duplicate) {
        return NextResponse.json({ error: '客户代码已存在' }, { status: 409 })
      }
    }

    // 5. 业务逻辑：组装更新数据
    const updateData: Record<string, unknown> = {}
    if (data.code !== undefined) updateData.code = data.code
    if (data.name !== undefined) updateData.name = data.name
    if (data.status !== undefined) updateData.status = data.status
    if (data.remark !== undefined) updateData.remark = data.remark ?? null
    await addSystemFields(updateData, authResult.user, false)

    const customer = await prisma.customer.update({
      where: { id: BigInt(customerId) },
      data: updateData as Prisma.customerUpdateInput,
    })

    // 6. 返回响应
    return NextResponse.json({ data: serializeBigInt(customer), message: '客户更新成功' })
  } catch (error) {
    return handleError(error, '更新客户失败')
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
    const customerId = Number(id)
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return NextResponse.json({ error: '客户 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.customer.findUnique({ where: { id: BigInt(customerId) } })
    if (!existing) {
      return NextResponse.json({ error: '客户不存在' }, { status: 404 })
    }

    // 4. 业务逻辑：被收入账单引用时禁删（保留核算痕迹；可改为停用）
    const refCount = await prisma.income_bill.count({
      where: { customer_id: BigInt(customerId) },
    })
    if (refCount > 0) {
      return NextResponse.json(
        { error: `该客户已有 ${refCount} 张收入账单，无法删除` },
        { status: 409 }
      )
    }

    await prisma.customer.delete({ where: { id: BigInt(customerId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '客户删除成功' })
  } catch (error) {
    return handleError(error, '删除客户失败')
  }
}
