"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import {
  ArrowDownToLine,
  CheckCheck,
  FileSpreadsheet,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react"
import { toast } from "sonner"
import { useCurrentUser } from "@/components/dashboard-layout"
import { DataTable, type DataTableSortState } from "@/components/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import { GenerateDialog, ImportDialog, TxnFormDialog } from "./txn-dialogs"

export interface TxnRow {
  id: string
  account_id: string
  post_date: string
  currency: string
  amount: string
  debit_credit: "DEBIT" | "CREDIT"
  balance: string | null
  txn_type: string | null
  counterparty_name: string | null
  counterparty_account: string | null
  summary: string | null
  message: string | null
  channel: string | null
  expense_id: string | null
  account: { id: string; name: string; account_type: string } | null
}

export interface AccountOption {
  id: string
  name: string
  account_type: string
}

export interface ExpenseCategoryOption {
  id: string
  name: string
}

const PAGE_SIZE = 20

function formatAmount(value: string | number): string {
  return Number(value).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function TransactionsTable() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "expense", "write")

  const [data, setData] = useState<TxnRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<DataTableSortState>({ field: "post_date", order: "desc" })
  const [loading, setLoading] = useState(true)

  // 筛选
  const [search, setSearch] = useState("")
  const [accountId, setAccountId] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [debitCredit, setDebitCredit] = useState("")
  const [status, setStatus] = useState("")

  // 下拉数据源
  const [accounts, setAccounts] = useState<AccountOption[]>([])
  const [categories, setCategories] = useState<ExpenseCategoryOption[]>([])

  // 多选（仅 借方+未核算 可选，用于生成支出）
  const [selected, setSelected] = useState<Set<string>>(new Set())

  // 弹窗
  const [importOpen, setImportOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [deleting, setDeleting] = useState<TxnRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const fetchTxns = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        sort: sort.field,
        order: sort.order,
      })
      if (search.trim()) params.set("search", search.trim())
      if (accountId) params.set("account_id", accountId)
      if (dateFrom) params.set("date_from", dateFrom)
      if (dateTo) params.set("date_to", dateTo)
      if (debitCredit) params.set("debit_credit", debitCredit)
      if (status) params.set("status", status)

      const res = await fetch(`/api/bank-transactions?${params.toString()}`)
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(json.error ?? "查询失败")
      }
      const json = (await res.json()) as {
        data: TxnRow[]
        pagination: { total: number; totalPages: number }
      }
      setData(json.data.map((t) => ({ ...t, id: String(t.id) })))
      setTotal(json.pagination.total)
      setTotalPages(json.pagination.totalPages)
      setSelected(new Set())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询银行流水失败")
    } finally {
      setLoading(false)
    }
  }, [page, sort, search, accountId, dateFrom, dateTo, debitCredit, status])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 筛选/分页变更后同步置 loading 再拉数，属预期级联渲染
    void fetchTxns()
  }, [fetchTxns])

  // 下拉数据源（启用中账户 + 支出叶子类目）
  useEffect(() => {
    void Promise.all([
      fetch("/api/accounts?status=active&unlimited=true").then((r) => r.json()),
      fetch("/api/categories?category_type=EXPENSE&leaf=true&unlimited=true").then((r) => r.json()),
    ]).then(([accountJson, categoryJson]) => {
      setAccounts(((accountJson as { data?: AccountOption[] }).data ?? []).map((a) => ({ ...a, id: String(a.id) })))
      setCategories(((categoryJson as { data?: ExpenseCategoryOption[] }).data ?? []).map((c) => ({ ...c, id: String(c.id) })))
    })
  }, [])

  const selectableRows = useMemo(
    () => data.filter((t) => t.debit_credit === "DEBIT" && t.expense_id == null),
    [data]
  )

  const toggleAll = useCallback(() => {
    setSelected((prev) => {
      if (selectableRows.length > 0 && selectableRows.every((r) => prev.has(r.id))) {
        return new Set()
      }
      return new Set(selectableRows.map((r) => r.id))
    })
  }, [selectableRows])

  const toggleOne = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const selectedTotalAmount = useMemo(
    () =>
      data
        .filter((t) => selected.has(t.id))
        .reduce((sum, t) => sum + Number(t.amount), 0),
    [data, selected]
  )

  const handleReset = useCallback(() => {
    setSearch("")
    setAccountId("")
    setDateFrom("")
    setDateTo("")
    setDebitCredit("")
    setStatus("")
    setPage(1)
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/bank-transactions/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "流水已删除")
      setDeleting(null)
      void fetchTxns()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除流水失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchTxns])

  const columns = useMemo<ColumnDef<TxnRow, unknown>[]>(() => {
    const cols: ColumnDef<TxnRow, unknown>[] = []

    if (canWrite) {
      cols.push({
        id: "select",
        header: () => (
          <Checkbox
            aria-label="全选可生成流水的行"
            checked={
              selectableRows.length > 0 && selectableRows.every((r) => selected.has(r.id))
            }
            onCheckedChange={toggleAll}
            disabled={selectableRows.length === 0}
          />
        ),
        cell: ({ row }) => {
          const selectable = row.original.debit_credit === "DEBIT" && row.original.expense_id == null
          return (
            <Checkbox
              aria-label={`选择流水 ${row.original.post_date}`}
              checked={selected.has(row.original.id)}
              onCheckedChange={() => toggleOne(row.original.id)}
              disabled={!selectable}
              className={selectable ? "" : "opacity-30"}
            />
          )
        },
      })
    }

    cols.push(
      {
        accessorKey: "post_date",
        header: "记账日期",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.post_date}</span>
        ),
      },
      {
        id: "account",
        header: "账户",
        cell: ({ row }) => row.original.account?.name ?? "—",
      },
      {
        accessorKey: "debit_credit",
        header: "借贷",
        cell: ({ row }) =>
          row.original.debit_credit === "DEBIT" ? (
            <Badge variant="secondary" className="border border-destructive/40 text-destructive">
              借
            </Badge>
          ) : (
            <Badge variant="secondary" className="border border-success/40 text-success">
              贷
            </Badge>
          ),
      },
      {
        accessorKey: "amount",
        header: "交易金额",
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
        accessorKey: "txn_type",
        header: "交易类型",
        cell: ({ row }) => row.original.txn_type ?? "—",
      },
      {
        accessorKey: "counterparty_name",
        header: "对方账户名",
        cell: ({ row }) => (
          <span className="block max-w-40 truncate text-sm" title={row.original.counterparty_name ?? ""}>
            {row.original.counterparty_name ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "summary",
        header: "摘要",
        cell: ({ row }) => (
          <span className="block max-w-44 truncate text-sm" title={row.original.summary ?? ""}>
            {row.original.summary ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "channel",
        header: "交易渠道",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{row.original.channel ?? "—"}</span>
        ),
      },
      {
        id: "status",
        header: "核算状态",
        cell: ({ row }) =>
          row.original.expense_id != null ? (
            <Badge className="border border-success/40 bg-success/10 text-success">
              <CheckCheck className="mr-1 size-3" />
              已生成支出
            </Badge>
          ) : (
            <Badge variant="secondary">未核算</Badge>
          ),
      }
    )

    if (canWrite) {
      cols.push({
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label="流水操作">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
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
  }, [canWrite, selected, selectableRows, toggleAll, toggleOne])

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
            placeholder="搜索对方 / 摘要 / 类型"
            className="h-9 w-48 pl-8"
          />
        </div>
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
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value)
            setPage(1)
          }}
          className="h-9 w-36"
          aria-label="记账日期起"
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
          aria-label="记账日期止"
        />
        <Select
          value={debitCredit || "ALL"}
          onValueChange={(v) => {
            setDebitCredit(v === "ALL" ? "" : v)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-24">
            <SelectValue placeholder="借贷" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部</SelectItem>
            <SelectItem value="DEBIT">借</SelectItem>
            <SelectItem value="CREDIT">贷</SelectItem>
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
            <SelectValue placeholder="核算状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部状态</SelectItem>
            <SelectItem value="pending">未核算</SelectItem>
            <SelectItem value="linked">已生成支出</SelectItem>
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
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-9" onClick={() => setImportOpen(true)}>
              <FileSpreadsheet className="mr-1 size-4" />
              导入 Excel
            </Button>
            <Button size="sm" className="h-9" onClick={() => setFormOpen(true)}>
              <Plus className="mr-1 size-4" />
              新增流水
            </Button>
          </div>
        )}
      </div>

      {/* 批量生成支出条（有勾选时出现） */}
      {canWrite && selected.size > 0 && (
        <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 px-4 py-2">
          <p className="text-sm">
            已选 <span className="font-mono font-semibold">{selected.size}</span> 笔借方流水，合计{" "}
            <span className="font-mono font-semibold">{formatAmount(selectedTotalAmount)}</span>
          </p>
          <Button size="sm" className="ml-auto h-8" onClick={() => setGenerateOpen(true)}>
            <ArrowDownToLine className="mr-1 size-3.5" />
            生成支出
          </Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setSelected(new Set())}>
            取消选择
          </Button>
        </div>
      )}

      {/* 表格 */}
      <DataTable
        columns={columns}
        data={data}
        loading={loading}
        emptyText="暂无流水，点击「导入 Excel」导入银行账单"
        sort={sort}
        onSortChange={(field) => {
          setSort((prev) =>
            prev.field === field
              ? { field, order: prev.order === "asc" ? "desc" : "asc" }
              : { field, order: "desc" }
          )
          setPage(1)
        }}
      />

      {/* 分页 */}
      <div className="flex items-center justify-between px-1">
        <p className="font-mono text-xs text-muted-foreground">共 {total} 条</p>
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

      {/* 弹窗组 */}
      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        accounts={accounts}
        onSuccess={() => void fetchTxns()}
      />
      <GenerateDialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        categories={categories}
        selectedIds={Array.from(selected)}
        selectedCount={selected.size}
        selectedAmount={selectedTotalAmount}
        onSuccess={() => void fetchTxns()}
      />
      <TxnFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        accounts={accounts}
        onSuccess={() => void fetchTxns()}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除流水</DialogTitle>
            <DialogDescription>
              确定删除 {deleting?.post_date} 的流水（
              {deleting ? formatAmount(deleting.amount) : ""}）吗？已生成支出的流水无法删除。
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
