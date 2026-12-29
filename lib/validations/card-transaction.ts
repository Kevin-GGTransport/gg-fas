import { z } from 'zod'

/** 勾选信用卡/油卡流水批量生成支出（类目固定挂「信用卡/油卡」） */
export const generateCardExpenseSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1, '请勾选要生成的流水')
    .max(200, '单次最多生成 200 笔'),
})

export type GenerateCardExpenseInput = z.infer<typeof generateCardExpenseSchema>
