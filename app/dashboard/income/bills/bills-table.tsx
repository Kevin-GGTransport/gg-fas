"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { MoreHorizontal, Plus, RotateCcw, Search } from "lucide-react"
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
import { BillForm } from "./bill-form"

interface IncomeBillRow {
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
  customer: { id: string; name: string } | null
  category: { id: string; name: string } | null
}

export interface CustomerOption {
  id: string
  code: string
  name: string
}

export interface CategoryOption {
  id: string
  name: string
  parent_id: string | null
}

const PAGE_SIZE = 20

/** 金额格式化：千分位 + 两位小数（数字用等宽表格数字，账本习惯） */
function formatAmount(value: string | number): string {
  return Number(value).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/** 收款状态「章」式徽章：已收实线章 / 未收虚线待盖 */
function ReceiptBadge({ status }: { status: "PENDING" | "RECEIVED" }) {
  if (status === "RECEIVED") {
    return (
      <span className="inline-flex items-center rounded-full border border-success/70 bg-success/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-widest text-success">
        已收
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-dashed border-muted-foreground/50 px-2.5 py-0.5 text-[11px] font-medium tracking-widest text-muted-foreground">
      未收
    </span>
  )
}

export function IncomeBillsTable() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "income-bills", "write")

  // 列表数据与分页/排序
  const [data, setData] = useState<IncomeBillRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<DataTableSortState>({ field: "bill_date", order: "desc" })
  const [loading, setLoading] = useState(true)

  // 筛选条件
  const [search, setSearch] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [customerId, setCustomerId] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [receiptStatus, setReceiptStatus] = useState("")

  // 下拉数据源
  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [categories, setCategories] = useState<CategoryOption[]>([])

  // 弹窗状态
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<IncomeBillRow | null>(null)
  const [deleting, setDeleting] = useState<IncomeBillRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const fetchBills = useCallback(async () => {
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
      if (customerId) params.set("customer_id", customerId)
      if (categoryId) params.set("category_id", categoryId)
      if (receiptStatus) params.set("receipt_status", receiptStatus)

      const res = await fetch(`/api/income-bills?${params.toString()}`)
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(json.error ?? "查询失败")
      }
      const json = (await res.json()) as {
        data: IncomeBillRow[]
        pagination: { total: number; totalPages: number }
      }
      setData(json.data)
      setTotal(json.pagination.total)
      setTotalPages(json.pagination.totalPages)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询账单失败")
    } finally {
      setLoading(false)
    }
  }, [page, sort, search, dateFrom, dateTo, customerId, categoryId, receiptStatus])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 筛选/分页变更后同步置 loading 再拉数，属预期级联渲染
    void fetchBills()
  }, [fetchBills])

  // 下拉数据源（客户 + 收入叶子类目）
  useEffect(() => {
    void Promise.all([
      fetch("/api/customers?unlimited=true").then((r) => r.json()),
      fetch("/api/categories?category_type=INCOME&leaf=true&unlimited=true").then((r) => r.json()),
    ]).then(([customerJson, categoryJson]) => {
      setCustomers(((customerJson as { data?: CustomerOption[] }).data ?? []).map((c) => ({ ...c, id: String(c.id) })))
      setCategories(((categoryJson as { data?: CategoryOption[] }).data ?? []).map((c) => ({ ...c, id: String(c.id) })))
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
    setCustomerId("")
    setCategoryId("")
    setReceiptStatus("")
    setPage(1)
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/income-bills/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "账单已删除")
      setDeleting(null)
      void fetchBills()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除账单失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchBills])

  /** 表单内快速新增客户后，追加进下拉并选中 */
  const handleCustomerCreated = useCallback((customer: CustomerOption) => {
    setCustomers((prev) =>
      prev.some((c) => String(c.id) === String(customer.id)) ? prev : [...prev, customer]
    )
  }, [])

  const columns = useMemo<ColumnDef<IncomeBillRow, unknown>[]>(() => {
    const cols: ColumnDef<IncomeBillRow, unknown>[] = [
      {
        accessorKey: "bill_no",
        header: "单号",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground">{row.original.bill_no}</span>
        ),
      },
      {
        accessorKey: "bill_date",
        header: "账单日期",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.bill_date}</span>
        ),
      },
      {
        id: "customer",
        header: "客户",
        cell: ({ row }) =>
          row.original.customer?.name ?? <span className="text-muted-foreground/50">—</span>,
      },
      {
        id: "category",
        header: "收入类目",
        cell: ({ row }) => row.original.category?.name ?? "—",
      },
      {
        accessorKey: "amount",
        header: "金额",
        enableSorting: true,
        meta: { align: "right" },
        cell: ({ row }) => (
          <span className="font-mono text-sm tabular-nums font-medium">
            {formatAmount(row.original.amount)}
            <span className="ml-1 text-[10px] font-normal text-muted-foreground">
              {row.original.currency}
            </span>
          </span>
        ),
      },
      {
        accessorKey: "receipt_status",
        header: "收款状态",
        cell: ({ row }) => <ReceiptBadge status={row.original.receipt_status} />,
      },
      {
        accessorKey: "summary",
        header: "摘要",
        cell: ({ row }) => (
          <span className="block max-w-48 truncate text-sm" title={row.original.summary ?? ""}>
            {row.original.summary ?? "—"}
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
              <Button variant="ghost" size="icon" className="size-8" aria-label="账单操作">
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
            placeholder="搜索单号 / 摘要"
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
          aria-label="账单日期起"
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
          aria-label="账单日期止"
        />
        <SelectWithClear
          value={customerId || null}
          onValueChange={(v) => {
            setCustomerId(v ?? "")
            setPage(1)
          }}
          className="h-9 w-40"
        >
          <SelectTrigger className="h-9 w-40">
            <SelectValue placeholder="全部客户" />
          </SelectTrigger>
          <SelectContent>
            {customers.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </SelectWithClear>
        <SelectWithClear
          value={categoryId || null}
          onValueChange={(v) => {
            setCategoryId(v ?? "")
            setPage(1)
          }}
          className="h-9 w-40"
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
        <Select
          value={receiptStatus || "ALL"}
          onValueChange={(v) => {
            setReceiptStatus(v === "ALL" ? "" : v)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-32">
            <SelectValue placeholder="收款状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部状态</SelectItem>
            <SelectItem value="PENDING">未收</SelectItem>
            <SelectItem value="RECEIVED">已收</SelectItem>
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
            新增账单
          </Button>
        )}
      </div>

      {/* 表格 */}
      <DataTable
        columns={columns}
        data={data}
        loading={loading}
        emptyText="暂无账单，点击「新增账单」录入第一笔收入"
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
      <BillForm
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        bill={editing}
        customers={customers}
        categories={categories}
        onCustomerCreated={handleCustomerCreated}
        onSuccess={() => void fetchBills()}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除账单</DialogTitle>
            <DialogDescription>
              确定删除账单 <span className="font-mono">{deleting?.bill_no}</span>
              （{deleting ? formatAmount(deleting.amount) : ""}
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
