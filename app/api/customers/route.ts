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
import { customerCreateSchema } from '@/lib/validations/customer'
import prisma from '@/lib/prisma'

/**
 * 客户列表 / 创建
 * GET  /api/customers?search=&unlimited=true （下拉数据源）
 * POST /api/customers（账单表单内快速新增，SUPER_ADMIN / ADMIN）
 */
export async function GET(request: NextRequest) {
  try {
    // 1. 权限检查
    const authResult = await checkAuth()
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const searchParams = request.nextUrl.searchParams
    const { page, limit } = parsePaginationParams(searchParams, 'code', 'asc', 500)
    const unlimited =
      searchParams.get('unlimited') === 'true' || searchParams.get('limit') === '0'
    const search = searchParams.get('search')?.trim()
    const status = searchParams.get('status')

    // 3. 查询（默认只返回启用中的客户；管理页传 status=all 看全部）
    const where: Prisma.customerWhereInput = {}
    if (status === 'active' || status === 'disabled') {
      where.status = status
    } else if (!status) {
      where.status = 'active'
    }
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ]
    }

    const [customers, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: unlimited ? undefined : (page - 1) * limit,
        take: unlimited ? 50000 : limit,
      }),
      prisma.customer.count({ where }),
    ])

    // 4. 返回响应
    return NextResponse.json(
      buildPaginationResponse(
        serializeBigInt(customers) as unknown[],
        total,
        unlimited ? 1 : page,
        unlimited ? total : limit
      )
    )
  } catch (error) {
    return handleError(error, '查询客户失败')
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
    const parsed = customerCreateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const { code, name, remark, status } = parsed.data

    // 4. 存在性检查：code 查重
    const exists = await prisma.customer.findUnique({ where: { code } })
    if (exists) {
      return NextResponse.json({ error: '客户代码已存在' }, { status: 409 })
    }

    // 5. 业务逻辑：创建
    const data = await addSystemFields(
      { code, name, status: status ?? 'active', remark: remark ?? null },
      authResult.user,
      true
    )
    const customer = await prisma.customer.create({
      data: data as Prisma.customerUncheckedCreateInput,
    })

    // 6. 返回响应
    return NextResponse.json(
      { data: serializeBigInt(customer), message: '客户创建成功' },
      { status: 201 }
    )
  } catch (error) {
    return handleError(error, '创建客户失败')
  }
}
