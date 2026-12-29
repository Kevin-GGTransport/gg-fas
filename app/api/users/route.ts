import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import type { Prisma } from '@prisma/client'
import {
  addSystemFields,
  buildPaginationResponse,
  handleValidationError,
  handleError,
  parsePaginationParams,
  requireRole,
  serializeBigInt,
} from '@/lib/api/helpers'
import { userCreateSchema } from '@/lib/validations/user'
import prisma from '@/lib/prisma'

/** 用户列表/创建仅超级管理员可用（权限分配入口） */
const USER_MANAGE_ROLES = ['SUPER_ADMIN']

/** 列表/创建均不返回 password_hash（显式字段选择） */
const USER_SELECT = {
  id: true,
  username: true,
  full_name: true,
  role: true,
  status: true,
  created_at: true,
  updated_at: true,
} satisfies Prisma.usersSelect

/**
 * 用户列表 / 创建
 * GET  /api/users?page=&limit=&search=&role=&status=
 * POST /api/users（SUPER_ADMIN；密码 bcrypt 哈希后落库）
 */
export async function GET(request: NextRequest) {
  try {
    // 1. 权限检查（仅超级管理员）
    const authResult = await requireRole(USER_MANAGE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const searchParams = request.nextUrl.searchParams
    const { page, limit } = parsePaginationParams(searchParams, 'id', 'asc')
    const search = searchParams.get('search')?.trim()
    const role = searchParams.get('role')
    const status = searchParams.get('status')

    // 3. 组装筛选条件
    const where: Prisma.usersWhereInput = {}
    if (search) {
      where.OR = [
        { username: { contains: search, mode: 'insensitive' } },
        { full_name: { contains: search, mode: 'insensitive' } },
      ]
    }
    if (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'VIEWER') {
      where.role = role
    }
    if (status === 'active' || status === 'disabled') {
      where.status = status
    }

    // 4. 业务逻辑：分页查询
    const [users, total] = await Promise.all([
      prisma.users.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: USER_SELECT,
      }),
      prisma.users.count({ where }),
    ])

    // 5. 返回响应
    return NextResponse.json(
      buildPaginationResponse(serializeBigInt(users) as unknown[], total, page, limit)
    )
  } catch (error) {
    return handleError(error, '查询用户失败')
  }
}

export async function POST(request: NextRequest) {
  try {
    // 1. 权限检查（仅超级管理员）
    const authResult = await requireRole(USER_MANAGE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const body = await request.json().catch(() => null)

    // 3. Zod 校验
    const parsed = userCreateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 4. 存在性检查：用户名查重
    const exists = await prisma.users.findUnique({ where: { username: data.username } })
    if (exists) {
      return NextResponse.json({ error: '用户名已存在' }, { status: 409 })
    }

    // 5. 业务逻辑：创建（密码哈希）
    const createData = await addSystemFields(
      {
        username: data.username,
        password_hash: await bcrypt.hash(data.password, 10),
        full_name: data.full_name ?? null,
        role: data.role,
        status: data.status,
      },
      authResult.user,
      true
    )
    const user = await prisma.users.create({
      data: createData as Prisma.usersUncheckedCreateInput,
      select: USER_SELECT,
    })

    // 6. 返回响应
    return NextResponse.json(
      { data: serializeBigInt(user), message: '用户创建成功' },
      { status: 201 }
    )
  } catch (error) {
    return handleError(error, '创建用户失败')
  }
}
