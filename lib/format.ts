/** 金额格式化：千分位 + 两位小数（配合 tabular-nums 等宽数字，账本习惯） */
export function formatAmount(value: string | number): string {
  return Number(value).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}
