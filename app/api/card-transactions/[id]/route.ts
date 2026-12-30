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
import { cardTxnUpdateSchema } from '@/lib/validations/card-transaction'
import prisma from '@/lib/prisma'

/**
 * 编辑信用卡流水（描述性字段：商户 / 卡号 / 交易类型 / 摘要；金额 / 日期属账单原文，不开放行内编辑）
 * PUT /api/card-transactions/[id]（SUPER_ADMIN / ADMIN）
 * 删除信用卡流水（SUPER_ADMIN / ADMIN；已生成支出的流水禁删）
 * DELETE /api/card-transactions/[id]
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
    const txnId = Number(id)
    if (!Number.isInteger(txnId) || txnId <= 0) {
      return NextResponse.json({ error: '流水 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.card_transaction.findUnique({ where: { id: BigInt(txnId) } })
    if (!existing) {
      return NextResponse.json({ error: '流水不存在' }, { status: 404 })
    }

    // 4. Zod 校验（全字段可选）
    const body = await request.json().catch(() => null)
    const parsed = cardTxnUpdateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 5. 组装更新
    const fields = ['card_no', 'merchant_name', 'txn_type', 'summary'] as const
    const updateData: Record<string, unknown> = {}
    for (const field of fields) {
      if (data[field] !== undefined) updateData[field] = data[field] ?? null
    }
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 })
    }
    await addSystemFields(updateData, authResult.user, false)

    const txn = await prisma.card_transaction.update({
      where: { id: BigInt(txnId) },
      data: updateData as Prisma.card_transactionUpdateInput,
    })

    // 6. 返回响应
    return NextResponse.json({ data: serializeBigInt(txn), message: '流水更新成功' })
  } catch (error) {
    return handleError(error, '更新流水失败')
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
    const txnId = Number(id)
    if (!Number.isInteger(txnId) || txnId <= 0) {
      return NextResponse.json({ error: '流水 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查 + 已核算保护
    const existing = await prisma.card_transaction.findUnique({ where: { id: BigInt(txnId) } })
    if (!existing) {
      return NextResponse.json({ error: '流水不存在' }, { status: 404 })
    }
    if (existing.expense_id != null) {
      return NextResponse.json(
        { error: '该流水已生成支出记录，请先删除对应支出后再删除流水' },
        { status: 409 }
      )
    }

    // 4. 业务逻辑：删除
    await prisma.card_transaction.delete({ where: { id: BigInt(txnId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '流水删除成功' })
  } catch (error) {
    return handleError(error, '删除流水失败')
  }
}
