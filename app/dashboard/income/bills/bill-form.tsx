"use client"

import * as React from "react"
import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Plus } from "lucide-react"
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
  incomeBillCreateSchema,
  RECEIPT_STATUS_OPTIONS,
  type IncomeBillCreateInput,
} from "@/lib/validations/income-bill"
import type { CategoryOption, CustomerOption } from "./bills-table"

const CURRENCY_LABELS: Record<string, string> = {
  CNY: "CNY 人民币",
  USD: "USD 美元",
  EUR: "EUR 欧元",
  HKD: "HKD 港币",
}

const RECEIPT_STATUS_LABELS: Record<string, string> = {
  PENDING: "未收",
  RECEIVED: "已收",
}

interface BillFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 传入则为编辑，null 为新增 */
  bill: {
    id: string
    bill_no: string
    bill_date: string
    amount: string
    currency: string
    summary: string | null
    remark: string | null
    customer_id: string | null
    receipt_status: "PENDING" | "RECEIVED"
    category_id: string
  } | null
  customers: CustomerOption[]
  categories: CategoryOption[]
  /** 快速新增客户成功后回调（追加进下拉选项） */
  onCustomerCreated: (customer: CustomerOption) => void
  onSuccess: () => void
}

/** 今天（本地时区）的 YYYY-MM-DD，作为新增账单默认日期 */
function todayYMD(): string {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${d.getFullYear()}-${m}-${day}`
}

export function BillForm({
  open,
  onOpenChange,
  bill,
  customers,
  categories,
  onCustomerCreated,
  onSuccess,
}: BillFormProps) {
  const [submitting, setSubmitting] = useState(false)
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false)
  const [quickCode, setQuickCode] = useState("")
  const [quickName, setQuickName] = useState("")
  const [quickSubmitting, setQuickSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors },
  } = useForm<IncomeBillCreateInput>({
    resolver: zodResolver(incomeBillCreateSchema),
    defaultValues: {
      bill_date: todayYMD(),
      amount: undefined,
      currency: "CNY",
      summary: "",
      remark: "",
      customer_id: null,
      receipt_status: "PENDING",
      category_id: undefined as unknown as number,
    },
  })

  // 弹窗打开时按新增/编辑重置表单
  React.useEffect(() => {
    if (!open) return
    if (bill) {
      reset({
        bill_date: bill.bill_date,
        amount: Number(bill.amount),
        currency: bill.currency as IncomeBillCreateInput["currency"],
        summary: bill.summary ?? "",
        remark: bill.remark ?? "",
        customer_id: bill.customer_id != null ? Number(bill.customer_id) : null,
        receipt_status: bill.receipt_status,
        category_id: Number(bill.category_id),
      })
    } else {
      reset({
        bill_date: todayYMD(),
        amount: undefined,
        currency: "CNY",
        summary: "",
        remark: "",
        customer_id: null,
        receipt_status: "PENDING",
        category_id: undefined as unknown as number,
      })
    }
  }, [open, bill, reset])

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const res = await fetch(
        bill ? `/api/income-bills/${bill.id}` : "/api/income-bills",
        {
          method: bill ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...values,
            customer_id: values.customer_id ?? null,
            summary: values.summary || null,
            remark: values.remark || null,
          }),
        }
      )
      const json = (await res.json().catch(() => ({}))) as {
        error?: string
        details?: { field: string; message: string }[]
        message?: string
      }
      if (!res.ok) {
        // 校验失败时展示第一条中文错误
        const detail = json.details?.[0]?.message
        toast.error(detail ?? json.error ?? "保存失败")
        return
      }
      toast.success(bill ? "账单已更新" : "账单已创建")
      onOpenChange(false)
      onSuccess()
    } catch {
      toast.error("网络异常，请稍后重试")
    } finally {
      setSubmitting(false)
    }
  })

  /** 快速新增客户（二级弹窗） */
  const handleQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickCode.trim() || !quickName.trim()) {
      toast.error("请填写客户代码和名称")
      return
    }
    setQuickSubmitting(true)
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: quickCode.trim(), name: quickName.trim() }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        data?: { id: string; code: string; name: string }
        error?: string
        details?: { message: string }[]
      }
      if (!res.ok) {
        toast.error(json.details?.[0]?.message ?? json.error ?? "创建客户失败")
        return
      }
      const customer = json.data!
      onCustomerCreated({ id: String(customer.id), code: customer.code, name: customer.name })
      setValue("customer_id", Number(customer.id), { shouldValidate: true })
      toast.success("客户已创建并选中")
      setQuickCustomerOpen(false)
      setQuickCode("")
      setQuickName("")
    } catch {
      toast.error("网络异常，请稍后重试")
    } finally {
      setQuickSubmitting(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{bill ? "编辑账单" : "新增账单"}</DialogTitle>
            <DialogDescription>
              {bill ? (
                <>
                  单号 <span className="font-mono">{bill.bill_no}</span>
                </>
              ) : (
                "单号保存后自动生成（REC-日期-序号）"
              )}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="bill_date">账单日期 *</Label>
                <Input id="bill_date" type="date" {...register("bill_date")} />
                {errors.bill_date && (
                  <p className="text-xs text-destructive">{errors.bill_date.message}</p>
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
                <div className="flex items-center justify-between">
                  <Label>客户</Label>
                  <button
                    type="button"
                    onClick={() => setQuickCustomerOpen(true)}
                    className="inline-flex items-center gap-0.5 text-xs text-primary hover:underline"
                  >
                    <Plus className="size-3" />
                    快速新增
                  </button>
                </div>
                <Controller
                  control={control}
                  name="customer_id"
                  render={({ field }) => (
                    <Select
                      value={field.value != null ? String(field.value) : ""}
                      onValueChange={(v) => field.onChange(v ? Number(v) : null)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="选择客户（可空）" />
                      </SelectTrigger>
                      <SelectContent>
                        {customers.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-2">
                <Label>收入类目 *</Label>
                <Controller
                  control={control}
                  name="category_id"
                  render={({ field }) => (
                    <Select
                      value={field.value != null ? String(field.value) : ""}
                      onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="选择收入类目" />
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
                <Label>币种 *</Label>
                <Controller
                  control={control}
                  name="currency"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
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

              <div className="space-y-2">
                <Label>收款状态 *</Label>
                <Controller
                  control={control}
                  name="receipt_status"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RECEIPT_STATUS_OPTIONS.map((s) => (
                          <SelectItem key={s} value={s}>
                            {RECEIPT_STATUS_LABELS[s]}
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
                placeholder="款项内容摘要（如：12 月运费）"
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
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                取消
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "保存中..." : "保存"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 快速新增客户（二级弹窗） */}
      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>快速新增客户</DialogTitle>
            <DialogDescription>仅填写代码与名称，详细信息可在客户管理中补充。</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickCustomer} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="quick-code">客户代码 *</Label>
              <Input
                id="quick-code"
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                placeholder="如 C003"
                required
                disabled={quickSubmitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="quick-name">客户名称 *</Label>
              <Input
                id="quick-name"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder="如 GNG Logistics"
                required
                disabled={quickSubmitting}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setQuickCustomerOpen(false)} disabled={quickSubmitting}>
                取消
              </Button>
              <Button type="submit" disabled={quickSubmitting}>
                {quickSubmitting ? "创建中..." : "创建"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
