import { z } from 'zod'

export const ACCOUNT_TYPE_OPTIONS = ['CHECK', 'CREDIT_CARD', 'FUEL_CARD', 'CASH'] as const

export const CURRENCY_OPTIONS = ['CNY', 'USD', 'EUR', 'HKD'] as const

export const STATUS_OPTIONS = ['active', 'disabled'] as const

export const accountCreateSchema = z.object({
  account_type: z.enum(ACCOUNT_TYPE_OPTIONS, { error: '请选择账户类型' }),
  name: z.string().min(1, '账户名称不能为空').max(100, '账户名称不能超过 100 字'),
  account_no: z.string().max(100, '账号不能超过 100 字').optional().nullable(),
  bank_name: z.string().max(100, '银行不能超过 100 字').optional().nullable(),
  currency: z.enum(CURRENCY_OPTIONS, { error: '币种不正确' }),
  status: z.enum(STATUS_OPTIONS, { error: '状态不正确' }),
  remark: z.string().max(500, '备注长度不能超过 500 字').optional().nullable(),
})

export const accountUpdateSchema = accountCreateSchema.partial()

export type AccountCreateInput = z.infer<typeof accountCreateSchema>
export type AccountUpdateInput = z.infer<typeof accountUpdateSchema>
