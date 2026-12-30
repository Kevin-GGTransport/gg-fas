import { z } from 'zod'

export const CATEGORY_TYPE_OPTIONS = ['EXPENSE', 'INCOME'] as const

export const STATUS_OPTIONS = ['active', 'disabled'] as const

export const categoryCreateSchema = z.object({
  /** 条目编号（目录章节式：10 / 20，子条目 10-1 / 10-2） */
  code: z
    .string()
    .trim()
    .max(50, '条目编号不能超过 50 字')
    .optional()
    .nullable(),
  name: z.string().min(1, '条目名称不能为空').max(100, '条目名称不能超过 100 字'),
  category_type: z.enum(CATEGORY_TYPE_OPTIONS, { error: '请选择条目类型' }),
  parent_id: z.number().int().positive('父条目不正确').optional().nullable(),
  sort_order: z
    .number({ error: '排序不能为空' })
    .int('排序必须为整数')
    .min(0, '排序不能为负数')
    .max(9999, '排序不能超过 9999'),
  status: z.enum(STATUS_OPTIONS, { error: '状态不正确' }),
  remark: z.string().max(500, '备注长度不能超过 500 字').optional().nullable(),
})

export const categoryUpdateSchema = categoryCreateSchema.partial()

/** 批量调整层级 / 顺序（拖拽落点提交） */
export const categoryReorderSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.number({ error: '条目 ID 不正确' }).int().positive(),
        parent_id: z
          .number()
          .int()
          .positive('父条目不正确')
          .optional()
          .nullable(),
        sort_order: z
          .number({ error: '排序不能为空' })
          .int('排序必须为整数')
          .min(0, '排序不能为负数')
          .max(9999, '排序不能超过 9999'),
      })
    )
    .min(1, '至少要有一条变更')
    .max(200, '一次最多调整 200 个条目'),
})

export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>
export type CategoryReorderInput = z.infer<typeof categoryReorderSchema>
