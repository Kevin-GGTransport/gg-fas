import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import type { Prisma } from '@prisma/client'
import {
  addSystemFields,
  handleValidationError,
  handleError,
  requireRole,
  serializeBigInt,
} from '@/lib/api/helpers'
import { userUpdateSchema } from '@/lib/validations/user'
import prisma from '@/lib/prisma'

const USER_MANAGE_ROLES = ['SUPER_ADMIN']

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
 * 用户操作（仅超级管理员）
 * PUT    /api/users/[id]（改角色/状态/重置密码；防自锁：不能改自己角色、不能停用自己）
 * DELETE /api/users/[id]（不能删除自己）
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 1. 权限检查（仅超级管理员）
    const authResult = await requireRole(USER_MANAGE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const { id } = await params
    const userId = Number(id)
    if (!Number.isInteger(userId) || userId <= 0) {
      return NextResponse.json({ error: '用户 ID 不正确' }, { status: 400 })
    }

    // 3. 存在性检查
    const existing = await prisma.users.findUnique({ where: { id: BigInt(userId) } })
    if (!existing) {
      return NextResponse.json({ error: '用户不存在' }, { status: 404 })
    }

    // 4. Zod 校验（全字段可选）
    const body = await request.json().catch(() => null)
    const parsed = userUpdateSchema.safeParse(body)
    if (!parsed.success) return handleValidationError(parsed.error)
    const data = parsed.data

    // 防自锁：不能修改自己的角色、不能停用自己
    const isSelf = BigInt(userId) === BigInt(authResult.user!.id)
    if (isSelf && data.role !== undefined && data.role !== existing.role) {
      return NextResponse.json({ error: '不能修改自己的角色' }, { status: 403 })
    }
    if (isSelf && data.status === 'disabled') {
      return NextResponse.json({ error: '不能停用自己的账号' }, { status: 403 })
    }

    // 5. 业务逻辑：组装更新数据（密码可选重置 → 哈希）
    const updateData: Record<string, unknown> = {}
    if (data.password !== undefined && data.password !== '') {
      updateData.password_hash = await bcrypt.hash(data.password, 10)
    }
    if (data.full_name !== undefined) updateData.full_name = data.full_name ?? null
    if (data.role !== undefined) updateData.role = data.role
    if (data.status !== undefined) updateData.status = data.status
    await addSystemFields(updateData, authResult.user, false)

    const user = await prisma.users.update({
      where: { id: BigInt(userId) },
      data: updateData as Prisma.usersUpdateInput,
      select: USER_SELECT,
    })

    // 6. 返回响应
    return NextResponse.json({ data: serializeBigInt(user), message: '用户更新成功' })
  } catch (error) {
    return handleError(error, '更新用户失败')
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 1. 权限检查（仅超级管理员）
    const authResult = await requireRole(USER_MANAGE_ROLES)
    if (authResult.error) return authResult.error

    // 2. 解析参数
    const { id } = await params
    const userId = Number(id)
    if (!Number.isInteger(userId) || userId <= 0) {
      return NextResponse.json({ error: '用户 ID 不正确' }, { status: 400 })
    }

    // 防自锁：不能删除自己
    if (BigInt(userId) === BigInt(authResult.user!.id)) {
      return NextResponse.json({ error: '不能删除自己的账号' }, { status: 403 })
    }

    // 3. 存在性检查
    const existing = await prisma.users.findUnique({ where: { id: BigInt(userId) } })
    if (!existing) {
      return NextResponse.json({ error: '用户不存在' }, { status: 404 })
    }

    // 4. 业务逻辑：删除
    await prisma.users.delete({ where: { id: BigInt(userId) } })

    // 5. 返回响应
    return NextResponse.json({ message: '用户删除成功' })
  } catch (error) {
    return handleError(error, '删除用户失败')
  }
}
