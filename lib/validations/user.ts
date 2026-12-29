import { z } from 'zod'

export const USER_ROLE_OPTIONS = ['SUPER_ADMIN', 'ADMIN', 'VIEWER'] as const

export const USER_STATUS_OPTIONS = ['active', 'disabled'] as const

export const userCreateSchema = z.object({
  username: z
    .string()
    .min(1, '用户名不能为空')
    .max(50, '用户名不能超过 50 字')
    .regex(/^[a-zA-Z0-9_-]+$/, '用户名仅限字母、数字、下划线和连字符'),
  password: z.string().min(6, '密码至少 6 位').max(100, '密码不能超过 100 字'),
  full_name: z.string().max(100, '姓名不能超过 100 字').optional().nullable(),
  role: z.enum(USER_ROLE_OPTIONS, { error: '请选择角色' }),
  status: z.enum(USER_STATUS_OPTIONS, { error: '请选择状态' }),
})

export const userUpdateSchema = z.object({
  password: z.string().min(6, '密码至少 6 位').max(100, '密码不能超过 100 字').optional(),
  full_name: z.string().max(100, '姓名不能超过 100 字').optional().nullable(),
  role: z.enum(USER_ROLE_OPTIONS, { error: '角色不正确' }).optional(),
  status: z.enum(USER_STATUS_OPTIONS, { error: '状态不正确' }).optional(),
})

export type UserCreateInput = z.infer<typeof userCreateSchema>
export type UserUpdateInput = z.infer<typeof userUpdateSchema>
