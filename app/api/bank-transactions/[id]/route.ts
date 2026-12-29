import { NextRequest, NextResponse } from 'next/server'
import { handleError, requireRole } from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import prisma from '@/lib/prisma'

/**
 * 删除银行流水（SUPER_ADMIN / ADMIN；已生成支出的流水禁删，保持核算可追溯）
 * DELETE /api/bank-transactions/[id]
 */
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
    const existing = await prisma.bank_transaction.findUnique({ where: { id: BigInt(txnId) } })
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
    await prisma.bank_transaction.delete({ where: { id: BigInt(txnId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '流水删除成功' })
  } catch (error) {
    return handleError(error, '删除流水失败')
  }
}
