import { z } from 'zod'

/** 金额最多两位小数 */
const twoDecimals = (v: number) => Math.round(v * 100) === v * 100

export const CURRENCY_OPTIONS = ['CNY', 'USD', 'EUR', 'HKD'] as const

export const expenseCreateSchema = z.object({
  expense_date: z
    .string()
    .min(1, '支出日期不能为空')
    .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD'),
  amount: z
    .number({ error: '金额不能为空' })
    .positive('金额必须大于 0')
    .refine(twoDecimals, '金额最多两位小数'),
  currency: z.enum(CURRENCY_OPTIONS, { error: '币种不正确' }),
  category_id: z.number({ error: '请选择支出条目' }).int().positive('请选择支出条目'),
  account_id: z.number({ error: '请选择付款账户' }).int().positive('请选择付款账户'),
  summary: z.string().max(500, '摘要长度不能超过 500 字').optional().nullable(),
  remark: z.string().max(500, '备注长度不能超过 500 字').optional().nullable(),
})

export const expenseUpdateSchema = expenseCreateSchema.partial()

export type ExpenseCreateInput = z.infer<typeof expenseCreateSchema>
export type ExpenseUpdateInput = z.infer<typeof expenseUpdateSchema>
