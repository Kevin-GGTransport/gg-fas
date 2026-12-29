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
import { incomeBillCreateSchema } from '@/lib/validations/income-bill'
import prisma from '@/lib/prisma'

/** 允许的排序字段（防任意字段注入 Prisma 查询） */
const SORTABLE_FIELDS = ['bill_date', 'amount', 'bill_no', 'created_at'] as const

const BILL_INCLUDE = {
  customer: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
} satisfies Prisma.income_billInclude

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * 收入账单列表 / 创建
 * GET  /api/income-bills?page=&limit=&sort=&order=&search=&date_from=&date_to=&customer_id=&category_id=&receipt_status=
 * POST /api/income-bills（SUPER_ADMIN / ADMIN；单号服务端生成 REC-YYYYMMDD-XXXX）
 */
export async function GET(request: NextRequest) {
  try {
    // 1. 权限检查（所有角色可读）
    const authResult = await checkAuth()
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const searchParams = request.nextUrl.searchParams
    const pagination = parsePaginationParams(searchParams, 'bill_date', 'desc')
    const sort = (SORTABLE_FIELDS as readonly string[]).includes(pagination.sort)
      ? pagination.sort
      : 'bill_date'
    const { page, limit, order } = pagination

    const search = searchParams.get('search')?.trim()
    const dateFrom = searchParams.get('date_from')
    const dateTo = searchParams.get('date_to')
    const customerId = searchParams.get('customer_id')
    const categoryId = searchParams.get('category_id')
    const receiptStatus = searchParams.get('receipt_status')

    // 3. 组装筛选条件
    const where: Prisma.income_billWhereInput = {}
    if (search) {
      where.OR = [
        { bill_no: { contains: search, mode: 'insensitive' } },
        { summary: { contains: search, mode: 'insensitive' } },
      ]
    }
    if (DATE_PATTERN.test(dateFrom ?? '') || DATE_PATTERN.test(dateTo ?? '')) {
      where.bill_date = {}
      if (dateFrom && DATE_PATTERN.test(dateFrom)) where.bill_date.gte = new Date(dateFrom)
      if (dateTo && DATE_PATTERN.test(dateTo)) where.bill_date.lte = new Date(dateTo)
    }
    if (customerId && /^\d+$/.test(customerId)) {
      where.customer_id = BigInt(customerId)
    }
    if (categoryId && /^\d+$/.test(categoryId)) {
      where.category_id = BigInt(categoryId)
    }
    if (receiptStatus === 'PENDING' || receiptStatus === 'RECEIVED') {
      where.receipt_status = receiptStatus
    }

    // 4. 业务逻辑：分页查询（bill_date 为 @db.Date 纯日历日，闭区间安全）
    const [bills, total] = await Promise.all([
      prisma.income_bill.findMany({
        where,
        orderBy: { [sort]: order },
        skip: (page - 1) * limit,
        take: limit,
        include: BILL_INCLUDE,
      }),
      prisma.income_bill.count({ where }),
    ])

    // 5. 返回响应
    return NextResponse.json(
      buildPaginationResponse(serializeBigInt(bills) as unknown[], total, page, limit)
    )
  } catch (error) {
    return handleError(error, '查询账单失败')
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
    const parsed = incomeBillCreateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 4. 存在性检查：类目必须是启用中的收入类目
    const category = await prisma.category.findUnique({
      where: { id: BigInt(data.category_id) },
    })
    if (!category || category.status !== 'active') {
      return NextResponse.json({ error: '收入类目不存在或已停用' }, { status: 400 })
    }
    if (category.category_type !== 'INCOME') {
      return NextResponse.json({ error: '所选类目不是收入类目' }, { status: 400 })
    }
    if (data.customer_id != null) {
      const customer = await prisma.customer.findUnique({
        where: { id: BigInt(data.customer_id) },
      })
      if (!customer || customer.status !== 'active') {
        return NextResponse.json({ error: '客户不存在或已停用' }, { status: 400 })
      }
    }

    // 5. 业务逻辑：生成单号（REC-账单日期-当日序号）并创建；并发撞号时重试递增
    const ymd = data.bill_date.replaceAll('-', '')
    const createData = await addSystemFields(
      {
        bill_date: new Date(data.bill_date),
        amount: data.amount,
        currency: data.currency,
        summary: data.summary ?? null,
        remark: data.remark ?? null,
        customer_id: data.customer_id != null ? BigInt(data.customer_id) : null,
        receipt_status: data.receipt_status,
        category_id: BigInt(data.category_id),
      },
      authResult.user,
      true
    )

    let bill: Awaited<ReturnType<typeof prisma.income_bill.findFirst>> = null
    for (let attempt = 0; attempt < 3; attempt++) {
      const todayCount = await prisma.income_bill.count({
        where: { bill_no: { startsWith: `REC-${ymd}` } },
      })
      try {
        bill = await prisma.income_bill.create({
          data: {
            ...createData,
            bill_no: `REC-${ymd}-${String(todayCount + 1).padStart(4, '0')}`,
          } as Prisma.income_billUncheckedCreateInput,
          include: BILL_INCLUDE,
        })
        break
      } catch (error) {
        // 单号并发冲突（P2002）→ 重试下一个序号；其他错误抛给外层
        if ((error as { code?: string }).code === 'P2002' && attempt < 2) continue
        throw error
      }
    }

    // 6. 返回响应
    return NextResponse.json(
      { data: serializeBigInt(bill), message: '账单创建成功' },
      { status: 201 }
    )
  } catch (error) {
    return handleError(error, '创建账单失败')
  }
}
