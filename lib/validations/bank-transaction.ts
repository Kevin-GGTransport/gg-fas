import { z } from 'zod'

/** 金额最多两位小数 */
const twoDecimals = (v: number) => Math.round(v * 100) === v * 100

export const CURRENCY_OPTIONS = ['CNY', 'USD', 'EUR', 'HKD'] as const

export const DEBIT_CREDIT_OPTIONS = ['DEBIT', 'CREDIT'] as const

export const DEBIT_CREDIT_LABELS: Record<string, string> = {
  DEBIT: '借（支出）',
  CREDIT: '贷（收入）',
}

export const bankTxnCreateSchema = z.object({
  account_id: z.number({ error: '请选择账户' }).int().positive('请选择账户'),
  post_date: z
    .string()
    .min(1, '记账日期不能为空')
    .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD'),
  currency: z.enum(CURRENCY_OPTIONS, { error: '币种不正确' }),
  amount: z
    .number({ error: '金额不能为空' })
    .positive('金额必须大于 0')
    .refine(twoDecimals, '金额最多两位小数'),
  debit_credit: z.enum(DEBIT_CREDIT_OPTIONS, { error: '请选择借贷标识' }),
  balance: z
    .number()
    .refine(twoDecimals, '余额最多两位小数')
    .optional()
    .nullable(),
  txn_type: z.string().max(50, '交易类型不能超过 50 字').optional().nullable(),
  counterparty_name: z.string().max(200, '对方账户名不能超过 200 字').optional().nullable(),
  counterparty_account: z.string().max(100, '对方账号不能超过 100 字').optional().nullable(),
  summary: z.string().max(500, '摘要不能超过 500 字').optional().nullable(),
  message: z.string().max(500, '附言不能超过 500 字').optional().nullable(),
  channel: z.string().max(100, '交易渠道不能超过 100 字').optional().nullable(),
})

export const bankTxnUpdateSchema = bankTxnCreateSchema.partial()

export type BankTxnCreateInput = z.infer<typeof bankTxnCreateSchema>
export type BankTxnUpdateInput = z.infer<typeof bankTxnUpdateSchema>

/** 勾选流水批量生成支出 */
export const generateExpenseSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1, '请勾选要生成的流水')
    .max(200, '单次最多生成 200 笔'),
  category_id: z.number({ error: '请选择支出类目' }).int().positive('请选择支出类目'),
})

export type GenerateExpenseInput = z.infer<typeof generateExpenseSchema>
