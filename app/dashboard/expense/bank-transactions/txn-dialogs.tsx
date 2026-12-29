"use client"

import * as React from "react"
import { useEffect, useRef, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowDownToLine, FileSpreadsheet } from "lucide-react"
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
  bankTxnCreateSchema,
  CURRENCY_OPTIONS,
  DEBIT_CREDIT_LABELS,
  type BankTxnCreateInput,
} from "@/lib/validations/bank-transaction"
import type { AccountOption, ExpenseCategoryOption } from "./transactions-table"

const CURRENCY_LABELS: Record<string, string> = {
  CNY: "CNY 人民币",
  USD: "USD 美元",
  EUR: "EUR 欧元",
  HKD: "HKD 港币",
}

// ─── 导入 Excel 弹窗 ───────────────────────────────────

interface ImportResult {
  inserted: number
  skipped: number
  failed: number
  errors: string[]
  total: number
}

export function ImportDialog({
  open,
  onOpenChange,
  accounts,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  accounts: AccountOption[]
  onSuccess: () => void
}) {
  const [accountId, setAccountId] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 弹窗关闭时清理文件与结果，属预期一次性重置
      setFile(null)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 同上
      setResult(null)
      if (fileRef.current) fileRef.current.value = ""
    }
  }, [open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!accountId) {
      toast.error("请选择所属账户")
      return
    }
    if (!file) {
      toast.error("请选择 Excel 文件")
      return
    }
    setSubmitting(true)
    try {
      const formData = new FormData()
      formData.set("file", file)
      formData.set("account_id", accountId)
      const res = await fetch("/api/bank-transactions/import", {
        method: "POST",
        body: formData,
      })
      const json = (await res.json().catch(() => ({}))) as {
        data?: ImportResult
        error?: string
        message?: string
      }
      if (!res.ok) {
        toast.error(json.error ?? "导入失败")
        return
      }
      setResult(json.data ?? null)
      toast.success(json.message ?? "导入完成")
      onSuccess()
    } catch {
      toast.error("网络异常，请稍后重试")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>导入银行账单 Excel</DialogTitle>
          <DialogDescription>
            表头需含：记账日期 / 货币 / 交易金额 / 交易类型 / 对方账户名 / 对方账号 / 借贷标识 /
            余额 / 摘要 / 附言 / 交易渠道（多余列忽略；重复行自动跳过）
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>所属账户 *</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger>
                <SelectValue placeholder="这笔账单属于哪张卡 / 账户" />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="import-file">Excel 文件 *</Label>
            <Input
              id="import-file"
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              disabled={submitting}
            />
            {file && (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <FileSpreadsheet className="size-3.5" />
                {file.name}
              </p>
            )}
          </div>

          {result && (
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <p>
                新增 <span className="font-mono font-semibold text-success">{result.inserted}</span>{" "}
                条，跳过重复{" "}
                <span className="font-mono font-semibold">{result.skipped}</span> 条，失败{" "}
                <span className="font-mono font-semibold text-destructive">{result.failed}</span> 条
                （共 {result.total} 行）
              </p>
              {result.errors.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {result.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              关闭
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "导入中..." : "开始导入"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── 生成支出弹窗 ─────────────────────────────────────

export function GenerateDialog({
  open,
  onOpenChange,
  categories,
  selectedIds,
  selectedCount,
  selectedAmount,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: ExpenseCategoryOption[]
  selectedIds: string[]
  selectedCount: number
  selectedAmount: number
  onSuccess: () => void
}) {
  const [categoryId, setCategoryId] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 弹窗关闭时清理类目选择，属预期一次性重置
    if (!open) setCategoryId("")
  }, [open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!categoryId) {
      toast.error("请选择支出类目")
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch("/api/bank-transactions/generate-expense", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: selectedIds.map((v) => Number(v)),
          category_id: Number(categoryId),
        }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        error?: string
        details?: { message: string }[]
        message?: string
      }
      if (!res.ok) {
        toast.error(json.details?.[0]?.message ?? json.error ?? "生成失败")
        return
      }
      toast.success(json.message ?? "已生成支出")
      onOpenChange(false)
      onSuccess()
    } catch {
      toast.error("网络异常，请稍后重试")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>由流水生成支出</DialogTitle>
          <DialogDescription>
            已选 {selectedCount} 笔借方流水，合计{" "}
            {selectedAmount.toLocaleString("zh-CN", { minimumFractionDigits: 2 })}
            ；支出日期/金额/账户取自流水，统一挂到所选类目。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>支出类目 *</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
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
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                "生成中..."
              ) : (
                <>
                  <ArrowDownToLine className="mr-1 size-3.5" />
                  生成 {selectedCount} 笔支出
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── 手动录入流水弹窗 ─────────────────────────────────

function todayYMD(): string {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${d.getFullYear()}-${m}-${day}`
}

export function TxnFormDialog({
  open,
  onOpenChange,
  accounts,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  accounts: AccountOption[]
  onSuccess: () => void
}) {
  const [submitting, setSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<BankTxnCreateInput>({
    resolver: zodResolver(bankTxnCreateSchema),
    defaultValues: {
      account_id: undefined as unknown as number,
      post_date: todayYMD(),
      currency: "CNY",
      amount: undefined,
      debit_credit: undefined as unknown as BankTxnCreateInput["debit_credit"],
      balance: null,
      txn_type: "",
      counterparty_name: "",
      counterparty_account: "",
      summary: "",
      message: "",
      channel: "",
    },
  })

  useEffect(() => {
    if (!open) return
    reset({
      account_id: undefined as unknown as number,
      post_date: todayYMD(),
      currency: "CNY",
      amount: undefined,
      debit_credit: undefined as unknown as BankTxnCreateInput["debit_credit"],
      balance: null,
      txn_type: "",
      counterparty_name: "",
      counterparty_account: "",
      summary: "",
      message: "",
      channel: "",
    })
  }, [open, reset])

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const res = await fetch("/api/bank-transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          balance: values.balance ?? null,
          txn_type: values.txn_type || null,
          counterparty_name: values.counterparty_name || null,
          counterparty_account: values.counterparty_account || null,
          summary: values.summary || null,
          message: values.message || null,
          channel: values.channel || null,
        }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        error?: string
        details?: { message: string }[]
      }
      if (!res.ok) {
        toast.error(json.details?.[0]?.message ?? json.error ?? "保存失败")
        return
      }
      toast.success("流水已创建")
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
          <DialogTitle>新增流水</DialogTitle>
          <DialogDescription>
            手动补录银行账单外的流水（正常账单请用「导入 Excel」）
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>所属账户 *</Label>
              <Controller
                control={control}
                name="account_id"
                render={({ field }) => (
                  <Select
                    value={field.value != null ? String(field.value) : ""}
                    onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择账户" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((a) => (
                        <SelectItem key={a.id} value={String(a.id)}>
                          {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.account_id && (
                <p className="text-xs text-destructive">{errors.account_id.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="post_date">记账日期 *</Label>
              <Input id="post_date" type="date" {...register("post_date")} />
              {errors.post_date && (
                <p className="text-xs text-destructive">{errors.post_date.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">交易金额 *</Label>
              <Input
                id="amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="正数金额（方向看借贷）"
                {...register("amount", { valueAsNumber: true })}
              />
              {errors.amount && (
                <p className="text-xs text-destructive">{errors.amount.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>借贷标识 *</Label>
              <Controller
                control={control}
                name="debit_credit"
                render={({ field }) => (
                  <Select
                    value={field.value ?? ""}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="借（支出）/ 贷（收入）" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DEBIT">{DEBIT_CREDIT_LABELS.DEBIT}</SelectItem>
                      <SelectItem value="CREDIT">{DEBIT_CREDIT_LABELS.CREDIT}</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.debit_credit && (
                <p className="text-xs text-destructive">{errors.debit_credit.message}</p>
              )}
            </div>

            <div className="space-y-2">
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

            <div className="space-y-2">
              <Label htmlFor="balance">余额</Label>
              <Input
                id="balance"
                type="number"
                step="0.01"
                placeholder="交易后余额（可空）"
                {...register("balance", { setValueAs: (v) => (v === "" ? null : Number(v)) })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="txn_type">交易类型</Label>
              <Input id="txn_type" placeholder="如：消费 / 手续费" {...register("txn_type")} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="channel">交易渠道</Label>
              <Input id="channel" placeholder="如：银联消费" {...register("channel")} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="counterparty_name">对方账户名</Label>
              <Input id="counterparty_name" placeholder="收款方名称" {...register("counterparty_name")} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="counterparty_account">对方账号</Label>
              <Input id="counterparty_account" placeholder="收款方账号" {...register("counterparty_account")} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="txn-summary">摘要</Label>
            <Textarea id="txn-summary" rows={2} placeholder="银行摘要" {...register("summary")} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="txn-message">附言</Label>
            <Textarea id="txn-message" rows={2} placeholder="转账附言（可空）" {...register("message")} />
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
  )
}
