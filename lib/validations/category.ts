import { z } from 'zod'

export const CATEGORY_TYPE_OPTIONS = ['EXPENSE', 'INCOME'] as const

export const STATUS_OPTIONS = ['active', 'disabled'] as const

export const categoryCreateSchema = z.object({
  name: z.string().min(1, '类目名称不能为空').max(100, '类目名称不能超过 100 字'),
  category_type: z.enum(CATEGORY_TYPE_OPTIONS, { error: '请选择类目类型' }),
  parent_id: z.number().int().positive('父类目不正确').optional().nullable(),
  sort_order: z
    .number({ error: '排序不能为空' })
    .int('排序必须为整数')
    .min(0, '排序不能为负数')
    .max(9999, '排序不能超过 9999'),
  status: z.enum(STATUS_OPTIONS, { error: '状态不正确' }),
  remark: z.string().max(500, '备注长度不能超过 500 字').optional().nullable(),
})

export const categoryUpdateSchema = categoryCreateSchema.partial()

export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>
