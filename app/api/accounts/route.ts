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
import { accountCreateSchema } from '@/lib/validations/account'
import prisma from '@/lib/prisma'

/**
 * 账户列表 / 创建
 * GET  /api/accounts?account_type=&status=&search=&unlimited=true（支出表单下拉）
 * POST /api/accounts（SUPER_ADMIN / ADMIN）
 */
export async function GET(request: NextRequest) {
  try {
    // 1. 权限检查
    const authResult = await checkAuth()
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const searchParams = request.nextUrl.searchParams
    const { page, limit } = parsePaginationParams(searchParams, 'id', 'asc')
    const unlimited =
      searchParams.get('unlimited') === 'true' || searchParams.get('limit') === '0'
    const accountType = searchParams.get('account_type')
    const status = searchParams.get('status')
    const search = searchParams.get('search')?.trim()

    // 3. 组装筛选条件
    const where: Prisma.accountWhereInput = {}
    if (accountType === 'CHECK' || accountType === 'CREDIT_CARD' || accountType === 'FUEL_CARD' || accountType === 'CASH') {
      where.account_type = accountType
    }
    if (status === 'active' || status === 'disabled') {
      where.status = status
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { account_no: { contains: search, mode: 'insensitive' } },
        { bank_name: { contains: search, mode: 'insensitive' } },
      ]
    }

    // 4. 业务逻辑：查询
    const [accounts, total] = await Promise.all([
      prisma.account.findMany({
        where,
        orderBy: [{ account_type: 'asc' }, { id: 'asc' }],
        skip: unlimited ? undefined : (page - 1) * limit,
        take: unlimited ? 50000 : limit,
      }),
      prisma.account.count({ where }),
    ])

    // 5. 返回响应
    return NextResponse.json(
      buildPaginationResponse(
        serializeBigInt(accounts) as unknown[],
        total,
        unlimited ? 1 : page,
        unlimited ? total : limit
      )
    )
  } catch (error) {
    return handleError(error, '查询账户失败')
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
    const parsed = accountCreateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 4. 业务逻辑：创建（同类型同名的账户查重）
    const duplicate = await prisma.account.findFirst({
      where: { account_type: data.account_type, name: data.name },
    })
    if (duplicate) {
      return NextResponse.json({ error: '同类型下已存在同名账户' }, { status: 409 })
    }

    const createData = await addSystemFields(
      {
        account_type: data.account_type,
        name: data.name,
        account_no: data.account_no ?? null,
        bank_name: data.bank_name ?? null,
        currency: data.currency,
        status: data.status,
        remark: data.remark ?? null,
      },
      authResult.user,
      true
    )
    const account = await prisma.account.create({
      data: createData as Prisma.accountUncheckedCreateInput,
    })

    // 5. 返回响应
    return NextResponse.json(
      { data: serializeBigInt(account), message: '账户创建成功' },
      { status: 201 }
    )
  } catch (error) {
    return handleError(error, '创建账户失败')
  }
}
