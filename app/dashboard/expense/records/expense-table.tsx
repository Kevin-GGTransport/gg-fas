"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { Banknote, CreditCard, Fuel, Landmark, MoreHorizontal, Plus, RotateCcw, Search } from "lucide-react"
import { toast } from "sonner"
import { useCurrentUser } from "@/components/dashboard-layout"
import { DataTable } from "@/components/data-table"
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
import {
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { SelectWithClear } from "@/components/ui/select-with-clear"
import { TableCell, TableRow } from "@/components/ui/table"
import { can } from "@/lib/auth/permissions"
import { formatAmount } from "@/lib/format"
import { ExpenseForm } from "./expense-form"

interface ExpenseRow {
  id: string
  expense_date: string
  amount: string
  currency: string
  summary: string | null
  remark: string | null
  category_id: string
  account_id: string
  category: { id: string; name: string } | null
  account: { id: string; name: string; account_type: string } | null
  bank_transactions: { id: string }[] | null
  card_transactions: { id: string }[] | null
}

export interface ExpenseCategoryOption {
  id: string
  name: string
}

export interface AccountOption {
  id: string
  name: string
  account_type: string
}

/** 账户类型：标签 + 图标（对应银行账单四种来源） */
export const ACCOUNT_TYPE_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  CHECK: { label: "支票", icon: Landmark },
  CREDIT_CARD: { label: "信用卡", icon: CreditCard },
  FUEL_CARD: { label: "加油卡", icon: Fuel },
  CASH: { label: "现金", icon: Banknote },
}

/** 账户类型小徽章（图标 + 文本） */
function AccountTypeBadge({ type }: { type: string }) {
  const meta = ACCOUNT_TYPE_META[type]
  if (!meta) return <span>{type}</span>
  const Icon = meta.icon
  return (
    <span className="inline-flex items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted-foreground">
      <Icon className="size-3" />
      {meta.label}
    </span>
  )
}

export function ExpenseTable() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "expense", "write")

  // 当前页行数据（本页合计用）+ 取数刷新键
  const [rows, setRows] = useState<ExpenseRow[]>([])
  const [refreshKey, setRefreshKey] = useState(0)

  // 筛选条件
  const [search, setSearch] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [accountId, setAccountId] = useState("")

  // 下拉数据源
  const [categories, setCategories] = useState<ExpenseCategoryOption[]>([])
  const [accounts, setAccounts] = useState<AccountOption[]>([])

  // 弹窗状态
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ExpenseRow | null>(null)
  const [deleting, setDeleting] = useState<ExpenseRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  /** 查询参数（DataTable 内部取数 + 分页 + 排序） */
  const query = useMemo(
    () => ({
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
      ...(categoryId ? { category_id: categoryId } : {}),
      ...(accountId ? { account_id: accountId } : {}),
    }),
    [search, dateFrom, dateTo, categoryId, accountId]
  )

  /** 本页金额合计（KDesign 式合计行） */
  const pageTotal = useMemo(() => rows.reduce((sum, r) => sum + Number(r.amount), 0), [rows])

  // 下拉数据源（支出叶子条目 + 启用中账户）
  useEffect(() => {
    void Promise.all([
      fetch("/api/categories?category_type=EXPENSE&leaf=true&unlimited=true").then((r) => r.json()),
      fetch("/api/accounts?status=active&unlimited=true").then((r) => r.json()),
    ]).then(([categoryJson, accountJson]) => {
      setCategories(((categoryJson as { data?: ExpenseCategoryOption[] }).data ?? []).map((c) => ({ ...c, id: String(c.id) })))
      setAccounts(((accountJson as { data?: AccountOption[] }).data ?? []).map((a) => ({ ...a, id: String(a.id) })))
    })
  }, [])

  /** 行内编辑提交（双击单元格）：字段映射 + PUT 局部更新 */
  const handleCellEdit = useCallback(
    async (row: ExpenseRow, columnId: string, value: string) => {
      const body: Record<string, unknown> =
        columnId === "amount"
          ? { amount: Number(value) }
          : columnId === "summary"
            ? { summary: value || null }
            : {}
      if (Object.keys(body).length === 0) return
      try {
        const res = await fetch(`/api/expenses/${row.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
        const json = (await res.json().catch(() => ({}))) as {
          error?: string
          details?: { message: string }[]
          message?: string
        }
        if (!res.ok) {
          toast.error(json.details?.[0]?.message ?? json.error ?? "保存失败")
          return
        }
        toast.success(json.message ?? "支出已更新")
        setRefreshKey((k) => k + 1)
      } catch {
        toast.error("网络异常，请稍后重试")
      }
    },
    []
  )

  const handleReset = useCallback(() => {
    setSearch("")
    setDateFrom("")
    setDateTo("")
    setCategoryId("")
    setAccountId("")
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/expenses/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "支出已删除")
      setDeleting(null)
      setRefreshKey((k) => k + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除支出失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting])

  const columns = useMemo<ColumnDef<ExpenseRow, unknown>[]>(() => {
    const cols: ColumnDef<ExpenseRow, unknown>[] = [
      {
        accessorKey: "expense_date",
        header: "支出日期",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.expense_date}</span>
        ),
      },
      {
        id: "category",
        header: "支出条目",
        cell: ({ row }) => row.original.category?.name ?? "—",
      },
      {
        id: "account",
        header: "付款账户",
        cell: ({ row }) =>
          row.original.account ? (
            <span className="flex items-center gap-2">
              <AccountTypeBadge type={row.original.account.account_type} />
              <span>{row.original.account.name}</span>
            </span>
          ) : (
            "—"
          ),
      },
      {
        accessorKey: "amount",
        header: "金额",
        enableSorting: true,
        meta: { align: "right", editable: true, editor: "number" },
        cell: ({ row }) => (
          <span className="font-mono text-sm font-medium tabular-nums">
            {formatAmount(row.original.amount)}
            <span className="ml-1 text-[10px] font-normal text-muted-foreground">
              {row.original.currency}
            </span>
          </span>
        ),
      },
      {
        accessorKey: "summary",
        header: "摘要",
        meta: { editable: true, editor: "text" },
        cell: ({ row }) => (
          <span className="flex max-w-56 items-center gap-1.5">
            {((row.original.bank_transactions?.length ?? 0) + (row.original.card_transactions?.length ?? 0)) > 0 && (
              <span
                className="shrink-0 rounded border border-primary/40 bg-primary/10 px-1 text-[10px] text-primary"
                title="由账单流水生成"
              >
                流水
              </span>
            )}
            <span className="truncate text-sm" title={row.original.summary ?? ""}>
              {row.original.summary ?? "—"}
            </span>
          </span>
        ),
      },
    ]

    if (canWrite) {
      cols.push({
        id: "actions",
        header: "操作",
        meta: { pin: "right" },
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label="支出操作">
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
            }}
            placeholder="搜索摘要 / 备注"
            className="h-9 w-52 pl-8"
          />
        </div>
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value)
          }}
          className="h-9 w-36"
          aria-label="支出日期起"
        />
        <span className="text-xs text-muted-foreground">至</span>
        <Input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value)
          }}
          className="h-9 w-36"
          aria-label="支出日期止"
        />
        <SelectWithClear
          value={categoryId || null}
          onValueChange={(v) => {
            setCategoryId(v ?? "")
          }}
        >
          <SelectTrigger className="h-9 w-40">
            <SelectValue placeholder="全部条目" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </SelectWithClear>
        <SelectWithClear
          value={accountId || null}
          onValueChange={(v) => {
            setAccountId(v ?? "")
          }}
        >
          <SelectTrigger className="h-9 w-40">
            <SelectValue placeholder="全部账户" />
          </SelectTrigger>
          <SelectContent>
            {accounts.map((a) => (
              <SelectItem key={a.id} value={String(a.id)}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </SelectWithClear>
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
            新增支出
          </Button>
        )}
      </div>

      {/* 表格 */}
      <DataTable
        columns={columns}
        url="/api/expenses"
        query={query}
        defaultSort={{ field: "expense_date", order: "desc" }}
        refreshKey={refreshKey}
        onRowsChange={setRows}
        onCellEdit={canWrite ? handleCellEdit : undefined}
        errorText="查询支出失败"
        emptyText="暂无支出记录，点击「新增支出」录入第一笔支出"
        footer={
          rows.length > 0 ? (
            <TableRow className="total-rule-strong">
              <TableCell colSpan={3} className="text-left font-medium">
                本页合计
              </TableCell>
              <TableCell className="text-right font-mono font-semibold tabular-nums">
                {formatAmount(pageTotal)}
              </TableCell>
              <TableCell colSpan={1 + (canWrite ? 1 : 0)} />
            </TableRow>
          ) : undefined
        }
      />

      {/* 新增 / 编辑弹窗 */}
      <ExpenseForm
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        expense={editing}
        categories={categories}
        accounts={accounts}
        onSuccess={() => setRefreshKey((k) => k + 1)}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除支出</DialogTitle>
            <DialogDescription>
              确定删除 {deleting?.expense_date} 的支出（
              {deleting ? formatAmount(deleting.amount) : ""}
              {deleting?.currency}）吗？删除后不可恢复。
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
