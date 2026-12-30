import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import {
  addSystemFields,
  checkAuth,
  handleValidationError,
  handleError,
  requireRole,
  serializeBigInt,
} from '@/lib/api/helpers'
import { WRITE_ROLES } from '@/lib/auth/permissions'
import { categoryCreateSchema } from '@/lib/validations/category'
import prisma from '@/lib/prisma'

/**
 * 条目列表 / 创建
 * GET  /api/categories?category_type=INCOME&leaf=true&status=active|all
 * POST /api/categories（SUPER_ADMIN / ADMIN；树形条目，记账挂叶子）
 */
export async function GET(request: NextRequest) {
  try {
    // 1. 权限检查
    const authResult = await checkAuth()
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const searchParams = request.nextUrl.searchParams
    const categoryType = searchParams.get('category_type')
    const leafOnly = searchParams.get('leaf') === 'true'
    const status = searchParams.get('status') || 'active'

    const where: Prisma.categoryWhereInput = {}
    if (status === 'active' || status === 'disabled') {
      where.status = status
    }
    if (categoryType === 'INCOME' || categoryType === 'EXPENSE') {
      where.category_type = categoryType
    }

    // 3. 业务逻辑：查询全部（含父子关系）后过滤叶子
    const categories = await prisma.category.findMany({
      where,
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        parent_id: true,
        category_type: true,
        sort_order: true,
        status: true,
        remark: true,
      },
    })

    // 有子条目的不是叶子
    const parentIds = new Set<bigint>(
      categories.filter((c) => c.parent_id !== null).map((c) => c.parent_id as bigint)
    )
    const result = leafOnly ? categories.filter((c) => !parentIds.has(c.id)) : categories

    // 4. 返回响应
    return NextResponse.json({ data: serializeBigInt(result), message: '查询成功' })
  } catch (error) {
    return handleError(error, '查询条目失败')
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
    const parsed = categoryCreateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 4. 存在性检查：父条目须存在且类型一致
    if (data.parent_id != null) {
      const parent = await prisma.category.findUnique({
        where: { id: BigInt(data.parent_id) },
      })
      if (!parent) {
        return NextResponse.json({ error: '父条目不存在' }, { status: 400 })
      }
      if (parent.category_type !== data.category_type) {
        return NextResponse.json({ error: '子条目类型须与父条目一致' }, { status: 400 })
      }
    }

    // 5. 业务逻辑：创建
    const createData = await addSystemFields(
      {
        name: data.name,
        code: data.code || null,
        category_type: data.category_type,
        parent_id: data.parent_id != null ? BigInt(data.parent_id) : null,
        sort_order: data.sort_order,
        status: data.status,
        remark: data.remark ?? null,
      },
      authResult.user,
      true
    )
    const category = await prisma.category.create({
      data: createData as Prisma.categoryUncheckedCreateInput,
    })

    // 6. 返回响应
    return NextResponse.json(
      { data: serializeBigInt(category), message: '条目创建成功' },
      { status: 201 }
    )
  } catch (error) {
    return handleError(error, '创建条目失败')
  }
}
