import { z } from 'zod'

export const STATUS_OPTIONS = ['active', 'disabled'] as const

export const customerCreateSchema = z.object({
  code: z.string().min(1, '客户代码不能为空').max(50, '客户代码不能超过 50 字'),
  name: z.string().min(1, '客户名称不能为空').max(200, '客户名称不能超过 200 字'),
  status: z.enum(STATUS_OPTIONS, { error: '状态不正确' }).optional(),
  remark: z.string().max(500, '备注长度不能超过 500 字').optional().nullable(),
})

export const customerUpdateSchema = customerCreateSchema.partial()

export type CustomerCreateInput = z.infer<typeof customerCreateSchema>
export type CustomerUpdateInput = z.infer<typeof customerUpdateSchema>
