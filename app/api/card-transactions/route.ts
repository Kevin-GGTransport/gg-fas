import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import {
  buildPaginationResponse,
  checkAuth,
  handleError,
  parsePaginationParams,
  serializeBigInt,
} from '@/lib/api/helpers'
import prisma from '@/lib/prisma'

/** 允许的排序字段 */
const SORTABLE_FIELDS = ['post_date', 'txn_date', 'amount', 'created_at'] as const

const CARD_INCLUDE = {
  account: { select: { id: true, name: true, account_type: true } },
  expense: { select: { id: true, summary: true } },
} satisfies Prisma.card_transactionInclude

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * 信用卡流水列表（类别由账户类型推导：FUEL_CARD = 油卡，CREDIT_CARD = 普通信用卡）
 * GET /api/card-transactions?account_id=&account_type=CREDIT_CARD|FUEL_CARD&date_from=&date_to=&status=pending|linked&search=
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
    const accountType = searchParams.get('account_type')
    const dateFrom = searchParams.get('date_from')
    const dateTo = searchParams.get('date_to')
    const status = searchParams.get('status')
    const search = searchParams.get('search')?.trim()

    // 3. 组装筛选条件
    const where: Prisma.card_transactionWhereInput = {}
    if (accountId && /^\d+$/.test(accountId)) {
      where.account_id = BigInt(accountId)
    }
    if (accountType === 'CREDIT_CARD' || accountType === 'FUEL_CARD') {
      where.account = { account_type: accountType }
    }
    if (DATE_PATTERN.test(dateFrom ?? '') || DATE_PATTERN.test(dateTo ?? '')) {
      where.post_date = {}
      if (dateFrom && DATE_PATTERN.test(dateFrom)) where.post_date.gte = new Date(dateFrom)
      if (dateTo && DATE_PATTERN.test(dateTo)) where.post_date.lte = new Date(dateTo)
    }
    if (status === 'pending') {
      where.expense_id = null
    } else if (status === 'linked') {
      where.expense_id = { not: null }
    }
    if (search) {
      where.OR = [
        { merchant_name: { contains: search, mode: 'insensitive' } },
        { card_no: { contains: search, mode: 'insensitive' } },
        { summary: { contains: search, mode: 'insensitive' } },
        { txn_type: { contains: search, mode: 'insensitive' } },
      ]
    }

    // 4. 业务逻辑：分页查询
    const [txns, total] = await Promise.all([
      prisma.card_transaction.findMany({
        where,
        orderBy: { [sort]: order },
        skip: (page - 1) * limit,
        take: limit,
        include: CARD_INCLUDE,
      }),
      prisma.card_transaction.count({ where }),
    ])

    // 5. 返回响应
    return NextResponse.json(
      buildPaginationResponse(serializeBigInt(txns) as unknown[], total, page, limit)
    )
  } catch (error) {
    return handleError(error, '查询信用卡流水失败')
  }
}
