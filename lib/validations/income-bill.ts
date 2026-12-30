import { z } from 'zod'

/** 金额最多两位小数 */
const twoDecimals = (v: number) => Math.round(v * 100) === v * 100

/** 支持的币种 */
export const CURRENCY_OPTIONS = ['CNY', 'USD', 'EUR', 'HKD'] as const

export const RECEIPT_STATUS_OPTIONS = ['PENDING', 'RECEIVED'] as const

export const incomeBillCreateSchema = z.object({
  bill_date: z
    .string()
    .min(1, '账单日期不能为空')
    .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD'),
  amount: z
    .number({ error: '金额不能为空' })
    .positive('金额必须大于 0')
    .refine(twoDecimals, '金额最多两位小数'),
  currency: z.enum(CURRENCY_OPTIONS, { error: '币种不正确' }),
  summary: z.string().max(500, '摘要长度不能超过 500 字').optional().nullable(),
  remark: z.string().max(500, '备注长度不能超过 500 字').optional().nullable(),
  customer_id: z.number().int().positive('客户不正确').optional().nullable(),
  receipt_status: z.enum(RECEIPT_STATUS_OPTIONS, { error: '收款状态不正确' }),
  category_id: z.number({ error: '请选择收入条目' }).int().positive('请选择收入条目'),
})

export const incomeBillUpdateSchema = incomeBillCreateSchema.partial()

export type IncomeBillCreateInput = z.infer<typeof incomeBillCreateSchema>
export type IncomeBillUpdateInput = z.infer<typeof incomeBillUpdateSchema>
