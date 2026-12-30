import { z } from 'zod'

/** 编辑信用卡流水（描述性字段；金额 / 日期属账单原文，不开放行内编辑） */
export const cardTxnUpdateSchema = z.object({
  card_no: z.string().max(50, '卡号不能超过 50 字').optional().nullable(),
  merchant_name: z.string().max(200, '商户名称不能超过 200 字').optional().nullable(),
  txn_type: z.string().max(50, '交易类型不能超过 50 字').optional().nullable(),
  summary: z.string().max(500, '摘要不能超过 500 字').optional().nullable(),
})

export type CardTxnUpdateInput = z.infer<typeof cardTxnUpdateSchema>

/** 勾选信用卡流水批量生成支出（条目固定挂「信用卡/油卡」） */
export const generateCardExpenseSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1, '请勾选要生成的流水')
    .max(200, '单次最多生成 200 笔'),
})

export type GenerateCardExpenseInput = z.infer<typeof generateCardExpenseSchema>
