"use client"

import * as React from "react"
import { useEffect, useRef, useState } from "react"
import { ArrowDownToLine, CreditCard } from "lucide-react"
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

interface AccountOption {
  id: string
  name: string
  account_type: string
}

interface ImportResult {
  inserted: number
  skipped: number
  failed: number
  errors: string[]
  total: number
}

// ─── 导入信用卡/油卡账单弹窗 ──────────────────────────

export function CardImportDialog({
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
      toast.error("请选择所属卡账户")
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
      const res = await fetch("/api/card-transactions/import", {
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
          <DialogTitle>导入信用卡/油卡账单</DialogTitle>
          <DialogDescription>
            表头需含：交易日 / 记账日 / 卡号 / 商户名称 / 交易类型 / 交易金额 /
            币种（缺失默认 USD）/ 摘要（多余列忽略；重复行自动跳过）
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>所属卡账户 *</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger>
                <SelectValue placeholder="这份账单属于哪张信用卡 / 加油卡" />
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
            <Label htmlFor="card-import-file">Excel 文件 *</Label>
            <Input
              id="card-import-file"
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              disabled={submitting}
            />
            {file && (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <CreditCard className="size-3.5" />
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

// ─── 生成支出弹窗（类目固定挂「信用卡/油卡」二级类目）────

export function CardGenerateDialog({
  open,
  onOpenChange,
  selectedIds,
  selectedCount,
  selectedAmount,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedIds: string[]
  selectedCount: number
  selectedAmount: number
  onSuccess: () => void
}) {
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await fetch("/api/card-transactions/generate-expense", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds.map((v) => Number(v)) }),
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
            已选 {selectedCount} 笔流水，合计{" "}
            {selectedAmount.toLocaleString("zh-CN", { minimumFractionDigits: 2 })}
            ；支出日期/金额/账户取自流水，统一计入「信用卡/油卡」类目。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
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
