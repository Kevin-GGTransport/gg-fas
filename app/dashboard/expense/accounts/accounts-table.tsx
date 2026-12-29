"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { zodResolver } from "@hookform/resolvers/zod"
import { MoreHorizontal, Plus, RotateCcw, Search } from "lucide-react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { useCurrentUser } from "@/components/dashboard-layout"
import { DataTable } from "@/components/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import { can } from "@/lib/auth/permissions"
import {
  ACCOUNT_TYPE_OPTIONS,
  accountCreateSchema,
  CURRENCY_OPTIONS,
  type AccountCreateInput,
} from "@/lib/validations/account"

interface AccountRow {
  id: string
  account_type: string
  name: string
  account_no: string | null
  bank_name: string | null
  currency: string
  status: string
  remark: string | null
}

const PAGE_SIZE = 20

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  CHECK: "支票",
  CREDIT_CARD: "信用卡",
  FUEL_CARD: "加油卡",
  CASH: "现金",
}

const ACCOUNT_TYPE_SELECT_LABELS: Record<string, string> = {
  CHECK: "支票（公司手写支票）",
  CREDIT_CARD: "信用卡（银行账单）",
  FUEL_CARD: "加油卡",
  CASH: "现金",
}

const CURRENCY_LABELS: Record<string, string> = {
  CNY: "CNY 人民币",
  USD: "USD 美元",
  EUR: "EUR 欧元",
  HKD: "HKD 港币",
}

export function AccountsTable() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "expense", "write")

  const [data, setData] = useState<AccountRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)

  // 筛选
  const [search, setSearch] = useState("")
  const [accountType, setAccountType] = useState("")
  const [status, setStatus] = useState("")

  // 弹窗
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AccountRow | null>(null)
  const [deleting, setDeleting] = useState<AccountRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const fetchAccounts = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      })
      if (search.trim()) params.set("search", search.trim())
      if (accountType) params.set("account_type", accountType)
      if (status) params.set("status", status)

      const res = await fetch(`/api/accounts?${params.toString()}`)
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(json.error ?? "查询失败")
      }
      const json = (await res.json()) as {
        data: AccountRow[]
        pagination: { total: number; totalPages: number }
      }
      setData(json.data)
      setTotal(json.pagination.total)
      setTotalPages(json.pagination.totalPages)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询账户失败")
    } finally {
      setLoading(false)
    }
  }, [page, search, accountType, status])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 筛选/分页变更后同步置 loading 再拉数，属预期级联渲染
    void fetchAccounts()
  }, [fetchAccounts])

  const handleReset = useCallback(() => {
    setSearch("")
    setAccountType("")
    setStatus("")
    setPage(1)
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/accounts/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "账户已删除")
      setDeleting(null)
      void fetchAccounts()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除账户失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchAccounts])

  const columns = useMemo<ColumnDef<AccountRow, unknown>[]>(() => {
    const cols: ColumnDef<AccountRow, unknown>[] = [
      {
        accessorKey: "account_type",
        header: "类型",
        cell: ({ row }) => (
          <Badge variant="secondary">
            {ACCOUNT_TYPE_LABELS[row.original.account_type] ?? row.original.account_type}
          </Badge>
        ),
      },
      { accessorKey: "name", header: "账户名称" },
      {
        accessorKey: "account_no",
        header: "账号",
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.account_no ?? "—"}</span>
        ),
      },
      {
        accessorKey: "bank_name",
        header: "银行",
        cell: ({ row }) => row.original.bank_name ?? "—",
      },
      {
        accessorKey: "currency",
        header: "币种",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground">{row.original.currency}</span>
        ),
      },
      {
        accessorKey: "status",
        header: "状态",
        cell: ({ row }) =>
          row.original.status === "active" ? (
            <Badge className="border border-success/40 bg-success/10 text-success">启用</Badge>
          ) : (
            <Badge variant="secondary">停用</Badge>
          ),
      },
      {
        accessorKey: "remark",
        header: "备注",
        cell: ({ row }) => (
          <span className="block max-w-40 truncate text-sm" title={row.original.remark ?? ""}>
            {row.original.remark ?? "—"}
          </span>
        ),
      },
    ]

    if (canWrite) {
      cols.push({
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label="账户操作">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => {
                  setEditing(row.original)
                  setFormOpen(true)
                }}
              >
                编辑
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => setDeleting(row.original)}
              >
                删除
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      })
    }

    return cols
  }, [canWrite])

  return (
    <div className="space-y-4">
      {/* 筛选条 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="搜索名称 / 账号 / 银行"
            className="h-9 w-56 pl-8"
          />
        </div>
        <Select
          value={accountType || "ALL"}
          onValueChange={(v) => {
            setAccountType(v === "ALL" ? "" : v)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-32">
            <SelectValue placeholder="类型" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部类型</SelectItem>
            {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status || "ALL"}
          onValueChange={(v) => {
            setStatus(v === "ALL" ? "" : v)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-28">
            <SelectValue placeholder="状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部状态</SelectItem>
            <SelectItem value="active">启用</SelectItem>
            <SelectItem value="disabled">停用</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleReset}
          className="h-9 px-2 text-muted-foreground"
        >
          <RotateCcw className="mr-1 size-3.5" />
          重置
        </Button>

        {canWrite && (
          <Button
            size="sm"
            className="ml-auto h-9"
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
          >
            <Plus className="mr-1 size-4" />
            新增账户
          </Button>
        )}
      </div>

      {/* 表格 */}
      <DataTable
        columns={columns}
        data={data}
        loading={loading}
        emptyText="暂无账户，点击「新增账户」建立支票户 / 信用卡 / 加油卡 / 现金账户"
      />

      {/* 分页 */}
      <div className="flex items-center justify-between px-1">
        <p className="font-mono text-xs text-muted-foreground">共 {total} 个</p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            上一页
          </Button>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {page} / {Math.max(1, totalPages)}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
          </Button>
        </div>
      </div>

      {/* 新增 / 编辑弹窗 */}
      <AccountFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        account={editing}
        onSuccess={() => void fetchAccounts()}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除账户</DialogTitle>
            <DialogDescription>
              确定删除「{deleting?.name}」吗？被支出记录引用的账户无法删除。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={deleteLoading}>
              取消
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteLoading}>
              {deleteLoading ? "删除中..." : "删除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** 新增 / 编辑账户弹窗（RHF + Zod） */
function AccountFormDialog({
  open,
  onOpenChange,
  account,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  account: AccountRow | null
  onSuccess: () => void
}) {
  const [submitting, setSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<AccountCreateInput>({
    resolver: zodResolver(accountCreateSchema),
    defaultValues: {
      account_type: undefined as unknown as AccountCreateInput["account_type"],
      name: "",
      account_no: "",
      bank_name: "",
      currency: "CNY",
      status: "active",
      remark: "",
    },
  })

  useEffect(() => {
    if (!open) return
    if (account) {
      reset({
        account_type: account.account_type as AccountCreateInput["account_type"],
        name: account.name,
        account_no: account.account_no ?? "",
        bank_name: account.bank_name ?? "",
        currency: account.currency as AccountCreateInput["currency"],
        status: account.status as AccountCreateInput["status"],
        remark: account.remark ?? "",
      })
    } else {
      reset({
        account_type: undefined as unknown as AccountCreateInput["account_type"],
        name: "",
        account_no: "",
        bank_name: "",
        currency: "CNY",
        status: "active",
        remark: "",
      })
    }
  }, [open, account, reset])

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const res = await fetch(account ? `/api/accounts/${account.id}` : "/api/accounts", {
        method: account ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          account_no: values.account_no || null,
          bank_name: values.bank_name || null,
          remark: values.remark || null,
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
      toast.success(account ? "账户已更新" : "账户已创建")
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
          <DialogTitle>{account ? "编辑账户" : "新增账户"}</DialogTitle>
          <DialogDescription>
            每个支票户 / 信用卡 / 加油卡 / 现金各建一条账户记录
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>账户类型 *</Label>
              <Controller
                control={control}
                name="account_type"
                render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="选择账户类型" />
                    </SelectTrigger>
                    <SelectContent>
                      {ACCOUNT_TYPE_OPTIONS.map((t) => (
                        <SelectItem key={t} value={t}>
                          {ACCOUNT_TYPE_SELECT_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.account_type && (
                <p className="text-xs text-destructive">{errors.account_type.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">账户名称 *</Label>
              <Input id="name" placeholder="如：招行信用卡-1234" {...register("name")} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="account_no">账号</Label>
              <Input id="account_no" placeholder="卡号 / 账号（可空）" {...register("account_no")} />
              {errors.account_no && (
                <p className="text-xs text-destructive">{errors.account_no.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="bank_name">银行</Label>
              <Input id="bank_name" placeholder="开户行（可空）" {...register("bank_name")} />
              {errors.bank_name && (
                <p className="text-xs text-destructive">{errors.bank_name.message}</p>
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
              <Label>状态 *</Label>
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">启用</SelectItem>
                      <SelectItem value="disabled">停用</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="remark">备注</Label>
            <Textarea id="remark" rows={2} placeholder="备注（可空）" {...register("remark")} />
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
