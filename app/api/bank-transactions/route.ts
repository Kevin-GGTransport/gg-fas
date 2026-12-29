import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import {
  addSystemFields,
  buildPaginationResponse,
  checkAuth,
  handleValidationError,
  handleError,
  parsePaginationParams,
  requireRole,
  serializeBigInt,
} from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import { bankTxnCreateSchema } from '@/lib/validations/bank-transaction'
import prisma from '@/lib/prisma'

/** 允许的排序字段 */
const SORTABLE_FIELDS = ['post_date', 'amount', 'created_at'] as const

const TXN_INCLUDE = {
  account: { select: { id: true, name: true, account_type: true } },
  expense: { select: { id: true, summary: true } },
} satisfies Prisma.bank_transactionInclude

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * 银行流水列表 / 手动录入
 * GET  /api/bank-transactions?account_id=&date_from=&date_to=&debit_credit=&status=pending|linked&search=
 * POST /api/bank-transactions（SUPER_ADMIN / ADMIN）
 */
export async function GET(request: NextRequest) {
  try {
    // 1. 权限检查（所有角色可读）
    const authResult = await checkAuth()
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const searchParams = request.nextUrl.searchParams
    const pagination = parsePaginationParams(searchParams, 'post_date', 'desc')
    const sort = (SORTABLE_FIELDS as readonly string[]).includes(pagination.sort)
      ? pagination.sort
      : 'post_date'
    const { page, limit, order } = pagination

    const accountId = searchParams.get('account_id')
    const dateFrom = searchParams.get('date_from')
    const dateTo = searchParams.get('date_to')
    const debitCredit = searchParams.get('debit_credit')
    const status = searchParams.get('status')
    const search = searchParams.get('search')?.trim()

    // 3. 组装筛选条件
    const where: Prisma.bank_transactionWhereInput = {}
    if (accountId && /^\d+$/.test(accountId)) {
      where.account_id = BigInt(accountId)
    }
    if (DATE_PATTERN.test(dateFrom ?? '') || DATE_PATTERN.test(dateTo ?? '')) {
      where.post_date = {}
      if (dateFrom && DATE_PATTERN.test(dateFrom)) where.post_date.gte = new Date(dateFrom)
      if (dateTo && DATE_PATTERN.test(dateTo)) where.post_date.lte = new Date(dateTo)
    }
    if (debitCredit === 'DEBIT' || debitCredit === 'CREDIT') {
      where.debit_credit = debitCredit
    }
    if (status === 'pending') {
      where.expense_id = null
    } else if (status === 'linked') {
      where.expense_id = { not: null }
    }
    if (search) {
      where.OR = [
        { counterparty_name: { contains: search, mode: 'insensitive' } },
        { summary: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
        { txn_type: { contains: search, mode: 'insensitive' } },
      ]
    }

    // 4. 业务逻辑：分页查询
    const [txns, total] = await Promise.all([
      prisma.bank_transaction.findMany({
        where,
        orderBy: { [sort]: order },
        skip: (page - 1) * limit,
        take: limit,
        include: TXN_INCLUDE,
      }),
      prisma.bank_transaction.count({ where }),
    ])

    // 5. 返回响应
    return NextResponse.json(
      buildPaginationResponse(serializeBigInt(txns) as unknown[], total, page, limit)
    )
  } catch (error) {
    return handleError(error, '查询银行流水失败')
  }
}

export async function POST(request: NextRequest) {
  try {
    // 1. 权限检查（写操作）
    const authResult = await requireRole(WRITE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const body = await request.json().catch(() => null)

    // 3. Zod 校验
    const parsed = bankTxnCreateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 4. 存在性检查：账户须存在且启用
    const account = await prisma.account.findUnique({
      where: { id: BigInt(data.account_id) },
    })
    if (!account || account.status !== 'active') {
      return NextResponse.json({ error: '账户不存在或已停用' }, { status: 400 })
    }

    // 5. 业务逻辑：创建
    const createData = await addSystemFields(
      {
        account_id: BigInt(data.account_id),
        post_date: new Date(data.post_date),
        currency: data.currency,
        amount: data.amount,
        debit_credit: data.debit_credit,
        balance: data.balance ?? null,
        txn_type: data.txn_type ?? null,
        counterparty_name: data.counterparty_name ?? null,
        counterparty_account: data.counterparty_account ?? null,
        summary: data.summary ?? null,
        message: data.message ?? null,
        channel: data.channel ?? null,
      },
      authResult.user,
      true
    )
    const txn = await prisma.bank_transaction.create({
      data: createData as Prisma.bank_transactionUncheckedCreateInput,
      include: TXN_INCLUDE,
    })

    // 6. 返回响应
    return NextResponse.json(
      { data: serializeBigInt(txn), message: '流水创建成功' },
      { status: 201 }
    )
  } catch (error) {
    return handleError(error, '创建流水失败')
  }
}
