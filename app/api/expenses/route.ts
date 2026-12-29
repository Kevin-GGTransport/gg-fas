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
import { expenseCreateSchema } from '@/lib/validations/expense'
import prisma from '@/lib/prisma'

/** 允许的排序字段 */
const SORTABLE_FIELDS = ['expense_date', 'amount', 'created_at'] as const

const EXPENSE_INCLUDE = {
  category: { select: { id: true, name: true } },
  account: { select: { id: true, name: true, account_type: true } },
  bank_transactions: { select: { id: true } },
  card_transactions: { select: { id: true } },
} satisfies Prisma.expense_expenseInclude

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * 支出记录列表 / 创建
 * GET  /api/expenses?page=&limit=&sort=&order=&search=&date_from=&date_to=&category_id=&account_id=
 * POST /api/expenses（SUPER_ADMIN / ADMIN）
 */
export async function GET(request: NextRequest) {
  try {
    // 1. 权限检查（所有角色可读）
    const authResult = await checkAuth()
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const searchParams = request.nextUrl.searchParams
    const pagination = parsePaginationParams(searchParams, 'expense_date', 'desc')
    const sort = (SORTABLE_FIELDS as readonly string[]).includes(pagination.sort)
      ? pagination.sort
      : 'expense_date'
    const { page, limit, order } = pagination

    const search = searchParams.get('search')?.trim()
    const dateFrom = searchParams.get('date_from')
    const dateTo = searchParams.get('date_to')
    const categoryId = searchParams.get('category_id')
    const accountId = searchParams.get('account_id')

    // 3. 组装筛选条件
    const where: Prisma.expense_expenseWhereInput = {}
    if (search) {
      where.OR = [
        { summary: { contains: search, mode: 'insensitive' } },
        { remark: { contains: search, mode: 'insensitive' } },
      ]
    }
    if (DATE_PATTERN.test(dateFrom ?? '') || DATE_PATTERN.test(dateTo ?? '')) {
      where.expense_date = {}
      if (dateFrom && DATE_PATTERN.test(dateFrom)) where.expense_date.gte = new Date(dateFrom)
      if (dateTo && DATE_PATTERN.test(dateTo)) where.expense_date.lte = new Date(dateTo)
    }
    if (categoryId && /^\d+$/.test(categoryId)) {
      where.category_id = BigInt(categoryId)
    }
    if (accountId && /^\d+$/.test(accountId)) {
      where.account_id = BigInt(accountId)
    }

    // 4. 业务逻辑：分页查询
    const [expenses, total] = await Promise.all([
      prisma.expense_expense.findMany({
        where,
        orderBy: { [sort]: order },
        skip: (page - 1) * limit,
        take: limit,
        include: EXPENSE_INCLUDE,
      }),
      prisma.expense_expense.count({ where }),
    ])

    // 5. 返回响应
    return NextResponse.json(
      buildPaginationResponse(serializeBigInt(expenses) as unknown[], total, page, limit)
    )
  } catch (error) {
    return handleError(error, '查询支出失败')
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
    const parsed = expenseCreateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 4. 存在性检查：类目须为启用中的支出类目；账户须为启用中
    const category = await prisma.category.findUnique({
      where: { id: BigInt(data.category_id) },
    })
    if (!category || category.status !== 'active') {
      return NextResponse.json({ error: '支出类目不存在或已停用' }, { status: 400 })
    }
    if (category.category_type !== 'EXPENSE') {
      return NextResponse.json({ error: '所选类目不是支出类目' }, { status: 400 })
    }
    const account = await prisma.account.findUnique({
      where: { id: BigInt(data.account_id) },
    })
    if (!account || account.status !== 'active') {
      return NextResponse.json({ error: '付款账户不存在或已停用' }, { status: 400 })
    }

    // 5. 业务逻辑：创建
    const createData = await addSystemFields(
      {
        expense_date: new Date(data.expense_date),
        amount: data.amount,
        currency: data.currency,
        category_id: BigInt(data.category_id),
        account_id: BigInt(data.account_id),
        summary: data.summary ?? null,
        remark: data.remark ?? null,
      },
      authResult.user,
      true
    )
    const expense = await prisma.expense_expense.create({
      data: createData as Prisma.expense_expenseUncheckedCreateInput,
      include: EXPENSE_INCLUDE,
    })

    // 6. 返回响应
    return NextResponse.json(
      { data: serializeBigInt(expense), message: '支出创建成功' },
      { status: 201 }
    )
  } catch (error) {
    return handleError(error, '创建支出失败')
  }
}
