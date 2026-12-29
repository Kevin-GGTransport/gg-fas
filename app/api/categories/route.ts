import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { checkAuth, handleError, serializeBigInt } from '@/lib/api/helpers'
import prisma from '@/lib/prisma'

/**
 * 类目列表（下拉数据源）
 * GET /api/categories?category_type=INCOME&leaf=true&status=active
 * - category_type：INCOME / EXPENSE（不传则返回全部）
 * - leaf=true：只返回叶子类目（无子类目，记账挂叶子）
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

    const where: Prisma.categoryWhereInput = { status }
    if (categoryType === 'INCOME' || categoryType === 'EXPENSE') {
      where.category_type = categoryType
    }

    // 3. 业务逻辑：查询全部（含父子关系）后过滤叶子
    const categories = await prisma.category.findMany({
      where,
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        parent_id: true,
        category_type: true,
        sort_order: true,
        status: true,
      },
    })

    // 有子类目的不是叶子
    const parentIds = new Set<bigint>(
      categories.filter((c) => c.parent_id !== null).map((c) => c.parent_id as bigint)
    )
    const result = leafOnly ? categories.filter((c) => !parentIds.has(c.id)) : categories

    // 4. 返回响应
    return NextResponse.json({ data: serializeBigInt(result), message: '查询成功' })
  } catch (error) {
    return handleError(error, '查询类目失败')
  }
}
