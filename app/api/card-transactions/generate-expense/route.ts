import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import {
  addSystemFields,
  handleValidationError,
  handleError,
  requireRole,
} from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import { generateCardExpenseSchema } from '@/lib/validations/card-transaction'
import prisma from '@/lib/prisma'

/**
 * 勾选信用卡/油卡流水批量生成支出记录
 * POST /api/card-transactions/generate-expense { ids: number[] }
 *
 * 规则：仅 金额 > 0 且未核算（expense_id 为空）的流水可生成；
 * 类目固定挂「信用卡/油卡」二级类目（支出记录 → 信用卡/油卡）；
 * 支出 = 记账日/金额/币种/账户 取自流水，摘要取 摘要→商户名称→交易类型 兜底；
 * 整批 $transaction 保证原子性。
 */
export async function POST(request: NextRequest) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数 + Zod 校验
    const body = await request.json().catch(() => null)
    const parsed = generateCardExpenseSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const { ids } = parsed.data

    // 3. 存在性检查：固定挂「信用卡/油卡」支出类目
    const category = await prisma.category.findFirst({
      where: { name: '信用卡/油卡', category_type: 'EXPENSE', status: 'active' },
    })
    if (!category) {
      return NextResponse.json(
        { error: '未找到启用中的「信用卡/油卡」支出类目，请在类目管理中创建' },
        { status: 400 }
      )
    }

    // 4. 业务逻辑：筛出可生成的流水（正金额 + 未核算）
    const txns = await prisma.card_transaction.findMany({
      where: {
        id: { in: ids.map((v) => BigInt(v)) },
        expense_id: null,
        amount: { gt: 0 },
      },
      include: { account: { select: { id: true, status: true, name: true } } },
    })
    if (txns.length === 0) {
      return NextResponse.json(
        { error: '没有可生成的流水（需金额大于 0 且未核算）' },
        { status: 400 }
      )
    }
    const inactiveAccount = txns.find((t) => t.account.status !== 'active')
    if (inactiveAccount) {
      return NextResponse.json(
        { error: `账户「${inactiveAccount.account.name}」已停用，请先启用` },
        { status: 400 }
      )
    }

    // 5. 整批事务：逐条生成支出并回写关联
    const created = await prisma.$transaction(async (tx) => {
      let count = 0
      for (const txn of txns) {
        const expenseData = await addSystemFields(
          {
            expense_date: txn.post_date,
            amount: txn.amount,
            currency: txn.currency,
            category_id: category.id,
            account_id: txn.account_id,
            summary: txn.summary || txn.merchant_name || txn.txn_type || '信用卡/油卡消费',
            remark: '由信用卡/油卡流水生成',
          },
          authResult.user,
          true
        )
        const expense = await tx.expense_expense.create({
          data: expenseData as Prisma.expense_expenseUncheckedCreateInput,
        })
        await tx.card_transaction.update({
          where: { id: txn.id },
          data: { expense_id: expense.id },
        })
        count++
      }
      return count
    })

    // 6. 返回响应
    return NextResponse.json({
      data: { created },
      message: `已生成 ${created} 笔支出记录`,
    })
  } catch (error) {
    return handleError(error, '生成支出失败')
  }
}
