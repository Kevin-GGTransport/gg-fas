import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import {
  addSystemFields,
  handleValidationError,
  handleError,
  requireRole,
} from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import { generateExpenseSchema } from '@/lib/validations/bank-transaction'
import prisma from '@/lib/prisma'

/**
 * 勾选银行流水批量生成支出记录
 * POST /api/bank-transactions/generate-expense { ids: number[], category_id: number }
 *
 * 规则：仅 借方（DEBIT）且未核算（expense_id 为空）的流水可生成；
 * 支出 = 记账日期/金额/币种/账户 取自流水，类目统一选择，摘要取 摘要→对方账户名→交易类型 兜底；
 * 整批 $transaction 保证原子性（逐条 create 以取回 id 与流水建立关联）。
 */
export async function POST(request: NextRequest) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数 + Zod 校验
    const body = await request.json().catch(() => null)
    const parsed = generateExpenseSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const { ids, category_id } = parsed.data

    // 3. 存在性检查：类目须为启用中的支出类目
    const category = await prisma.category.findUnique({
      where: { id: BigInt(category_id) },
    })
    if (!category || category.status !== 'active') {
      return NextResponse.json({ error: '支出类目不存在或已停用' }, { status: 400 })
    }
    if (category.category_type !== 'EXPENSE') {
      return NextResponse.json({ error: '所选类目不是支出类目' }, { status: 400 })
    }

    // 4. 业务逻辑：筛出可生成的流水（借方 + 未核算）
    const txns = await prisma.bank_transaction.findMany({
      where: {
        id: { in: ids.map((v) => BigInt(v)) },
        expense_id: null,
        debit_credit: 'DEBIT',
      },
      include: { account: { select: { id: true, status: true, name: true } } },
    })
    if (txns.length === 0) {
      return NextResponse.json(
        { error: '没有可生成的流水（需为「借」方且未核算）' },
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

    // 5. 整批事务：逐条生成支出并回写关联（需取回每笔支出 id，故不用 createMany）
    const created = await prisma.$transaction(async (tx) => {
      let count = 0
      for (const txn of txns) {
        const expenseData = await addSystemFields(
          {
            expense_date: txn.post_date,
            amount: txn.amount,
            currency: txn.currency,
            category_id: BigInt(category_id),
            account_id: txn.account_id,
            summary: txn.summary || txn.counterparty_name || txn.txn_type || '银行流水',
            remark: '由银行流水生成',
          },
          authResult.user,
          true
        )
        const expense = await tx.expense_expense.create({
          data: expenseData as Prisma.expense_expenseUncheckedCreateInput,
        })
        await tx.bank_transaction.update({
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
