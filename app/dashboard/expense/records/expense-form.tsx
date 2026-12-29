"use client"

import * as React from "react"
import { useEffect } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  CURRENCY_OPTIONS,
  expenseCreateSchema,
  type ExpenseCreateInput,
} from "@/lib/validations/expense"
import { ACCOUNT_TYPE_META, type AccountOption, type ExpenseCategoryOption } from "./expense-table"

const CURRENCY_LABELS: Record<string, string> = {
  CNY: "CNY 人民币",
  USD: "USD 美元",
  EUR: "EUR 欧元",
  HKD: "HKD 港币",
}

interface ExpenseFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 传入则为编辑，null 为新增 */
  expense: {
    id: string
    expense_date: string
    amount: string
    currency: string
    summary: string | null
    remark: string | null
    category_id: string
    account_id: string
  } | null
  categories: ExpenseCategoryOption[]
  accounts: AccountOption[]
  onSuccess: () => void
}

/** 今天（本地时区）的 YYYY-MM-DD */
function todayYMD(): string {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${d.getFullYear()}-${m}-${day}`
}

export function ExpenseForm({
  open,
  onOpenChange,
  expense,
  categories,
  accounts,
  onSuccess,
}: ExpenseFormProps) {
  const [submitting, setSubmitting] = React.useState(false)

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<ExpenseCreateInput>({
    resolver: zodResolver(expenseCreateSchema),
    defaultValues: {
      expense_date: todayYMD(),
      amount: undefined,
      currency: "CNY",
      category_id: undefined as unknown as number,
      account_id: undefined as unknown as number,
      summary: "",
      remark: "",
    },
  })

  // 弹窗打开时按新增/编辑重置表单
  useEffect(() => {
    if (!open) return
    if (expense) {
      reset({
        expense_date: expense.expense_date,
        amount: Number(expense.amount),
        currency: expense.currency as ExpenseCreateInput["currency"],
        category_id: Number(expense.category_id),
        account_id: Number(expense.account_id),
        summary: expense.summary ?? "",
        remark: expense.remark ?? "",
      })
    } else {
      reset({
        expense_date: todayYMD(),
        amount: undefined,
        currency: "CNY",
        category_id: undefined as unknown as number,
        account_id: undefined as unknown as number,
        summary: "",
        remark: "",
      })
    }
  }, [open, expense, reset])

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const res = await fetch(expense ? `/api/expenses/${expense.id}` : "/api/expenses", {
        method: expense ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          summary: values.summary || null,
          remark: values.remark || null,
        }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        error?: string
        details?: { field: string; message: string }[]
        message?: string
      }
      if (!res.ok) {
        const detail = json.details?.[0]?.message
        toast.error(detail ?? json.error ?? "保存失败")
        return
      }
      toast.success(expense ? "支出已更新" : "支出已创建")
      onOpenChange(false)
      onSuccess()
    } catch {
      toast.error("网络异常，请稍后重试")
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{expense ? "编辑支出" : "新增支出"}</DialogTitle>
          <DialogDescription>
            支出来源：公司支票 / 信用卡银行账单 / 加油卡 / 现金
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="expense_date">支出日期 *</Label>
              <Input id="expense_date" type="date" {...register("expense_date")} />
              {errors.expense_date && (
                <p className="text-xs text-destructive">{errors.expense_date.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">金额 *</Label>
              <Input
                id="amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                {...register("amount", { valueAsNumber: true })}
              />
              {errors.amount && (
                <p className="text-xs text-destructive">{errors.amount.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>支出类目 *</Label>
              <Controller
                control={control}
                name="category_id"
                render={({ field }) => (
                  <Select
                    value={field.value != null ? String(field.value) : ""}
                    onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择支出类目" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.category_id && (
                <p className="text-xs text-destructive">{errors.category_id.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>付款账户 *</Label>
              <Controller
                control={control}
                name="account_id"
                render={({ field }) => (
                  <Select
                    value={field.value != null ? String(field.value) : ""}
                    onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择付款账户" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((a) => {
                        const meta = ACCOUNT_TYPE_META[a.account_type]
                        return (
                          <SelectItem key={a.id} value={String(a.id)}>
                            {meta ? `[${meta.label}] ` : ""}
                            {a.name}
                          </SelectItem>
                        )
                      })}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.account_id && (
                <p className="text-xs text-destructive">{errors.account_id.message}</p>
              )}
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label>币种 *</Label>
              <Controller
                control={control}
                name="currency"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCY_OPTIONS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {CURRENCY_LABELS[c]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="summary">摘要</Label>
            <Textarea
              id="summary"
              rows={2}
              placeholder="款项内容摘要（如：11 月油费）"
              {...register("summary")}
            />
            {errors.summary && (
              <p className="text-xs text-destructive">{errors.summary.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="remark">备注</Label>
            <Textarea id="remark" rows={2} placeholder="备注（可空）" {...register("remark")} />
            {errors.remark && (
              <p className="text-xs text-destructive">{errors.remark.message}</p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
