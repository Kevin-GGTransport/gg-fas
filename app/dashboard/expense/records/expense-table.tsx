"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { Banknote, CreditCard, Fuel, Landmark, MoreHorizontal, Plus, RotateCcw, Search } from "lucide-react"
import { toast } from "sonner"
import { useCurrentUser } from "@/components/dashboard-layout"
import { DataTable, type DataTableSortState } from "@/components/data-table"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { SelectWithClear } from "@/components/ui/select-with-clear"
import { can } from "@/lib/auth/permissions"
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

const PAGE_SIZE = 20

/** 账户类型：标签 + 图标（对应银行账单四种来源） */
export const ACCOUNT_TYPE_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  CHECK: { label: "支票", icon: Landmark },
  CREDIT_CARD: { label: "信用卡", icon: CreditCard },
  FUEL_CARD: { label: "加油卡", icon: Fuel },
  CASH: { label: "现金", icon: Banknote },
}

/** 金额格式化：千分位 + 两位小数 */
function formatAmount(value: string | number): string {
  return Number(value).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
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

  // 列表数据与分页/排序
  const [data, setData] = useState<ExpenseRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<DataTableSortState>({ field: "expense_date", order: "desc" })
  const [loading, setLoading] = useState(true)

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

  const fetchExpenses = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        sort: sort.field,
        order: sort.order,
      })
      if (search.trim()) params.set("search", search.trim())
      if (dateFrom) params.set("date_from", dateFrom)
      if (dateTo) params.set("date_to", dateTo)
      if (categoryId) params.set("category_id", categoryId)
      if (accountId) params.set("account_id", accountId)

      const res = await fetch(`/api/expenses?${params.toString()}`)
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(json.error ?? "查询失败")
      }
      const json = (await res.json()) as {
        data: ExpenseRow[]
        pagination: { total: number; totalPages: number }
      }
      setData(json.data)
      setTotal(json.pagination.total)
      setTotalPages(json.pagination.totalPages)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询支出失败")
    } finally {
      setLoading(false)
    }
  }, [page, sort, search, dateFrom, dateTo, categoryId, accountId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 筛选/分页变更后同步置 loading 再拉数，属预期级联渲染
    void fetchExpenses()
  }, [fetchExpenses])

  // 下拉数据源（支出叶子类目 + 启用中账户）
  useEffect(() => {
    void Promise.all([
      fetch("/api/categories?category_type=EXPENSE&leaf=true&unlimited=true").then((r) => r.json()),
      fetch("/api/accounts?status=active&unlimited=true").then((r) => r.json()),
    ]).then(([categoryJson, accountJson]) => {
      setCategories(((categoryJson as { data?: ExpenseCategoryOption[] }).data ?? []).map((c) => ({ ...c, id: String(c.id) })))
      setAccounts(((accountJson as { data?: AccountOption[] }).data ?? []).map((a) => ({ ...a, id: String(a.id) })))
    })
  }, [])

  const handleSortChange = useCallback((field: string) => {
    setSort((prev) =>
      prev.field === field
        ? { field, order: prev.order === "asc" ? "desc" : "asc" }
        : { field, order: "desc" }
    )
    setPage(1)
  }, [])

  const handleReset = useCallback(() => {
    setSearch("")
    setDateFrom("")
    setDateTo("")
    setCategoryId("")
    setAccountId("")
    setPage(1)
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
      void fetchExpenses()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除支出失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchExpenses])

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
        header: "支出类目",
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
        meta: { align: "right" },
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
              setPage(1)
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
            setPage(1)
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
            setPage(1)
          }}
          className="h-9 w-36"
          aria-label="支出日期止"
        />
        <SelectWithClear
          value={categoryId || null}
          onValueChange={(v) => {
            setCategoryId(v ?? "")
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-40">
            <SelectValue placeholder="全部类目" />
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
            setPage(1)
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
        data={data}
        loading={loading}
        emptyText="暂无支出记录，点击「新增支出」录入第一笔支出"
        sort={sort}
        onSortChange={handleSortChange}
      />

      {/* 分页 */}
      <div className="flex items-center justify-between px-1">
        <p className="font-mono text-xs text-muted-foreground">共 {total} 笔</p>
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
      <ExpenseForm
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        expense={editing}
        categories={categories}
        accounts={accounts}
        onSuccess={() => void fetchExpenses()}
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
