"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { MoreHorizontal, Plus, RotateCcw, Search } from "lucide-react"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { SelectWithClear } from "@/components/ui/select-with-clear"
import { TableCell, TableRow } from "@/components/ui/table"
import { can } from "@/lib/auth/permissions"
import { formatAmount } from "@/lib/format"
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

/** 收款状态「章」式徽章：已收实线章 / 未收虚线待盖 */
function ReceiptBadge({ status }: { status: "PENDING" | "RECEIVED" }) {
  if (status === "RECEIVED") {
    return (
      <span className="inline-flex items-center rounded-[2px] border border-success/70 bg-success/10 px-2 py-0.5 font-serif text-[11px] font-semibold tracking-[0.2em] text-success">
        已收
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-[2px] border border-dashed border-muted-foreground/50 px-2 py-0.5 font-serif text-[11px] font-medium tracking-[0.2em] text-muted-foreground">
      未收
    </span>
  )
}

export function IncomeBillsTable() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "income-bills", "write")

  // 当前页行数据（本页合计用）+ 取数刷新键
  const [rows, setRows] = useState<IncomeBillRow[]>([])
  const [refreshKey, setRefreshKey] = useState(0)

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

  /** 查询参数（DataTable 内部取数 + 分页 + 排序） */
  const query = useMemo(
    () => ({
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
      ...(customerId ? { customer_id: customerId } : {}),
      ...(categoryId ? { category_id: categoryId } : {}),
      ...(receiptStatus ? { receipt_status: receiptStatus } : {}),
    }),
    [search, dateFrom, dateTo, customerId, categoryId, receiptStatus]
  )

  /** 本页金额合计（KDesign 式合计行） */
  const pageTotal = useMemo(() => rows.reduce((sum, r) => sum + Number(r.amount), 0), [rows])

  // 下拉数据源（客户 + 收入叶子条目）
  useEffect(() => {
    void Promise.all([
      fetch("/api/customers?unlimited=true").then((r) => r.json()),
      fetch("/api/categories?category_type=INCOME&leaf=true&unlimited=true").then((r) => r.json()),
    ]).then(([customerJson, categoryJson]) => {
      setCustomers(((customerJson as { data?: CustomerOption[] }).data ?? []).map((c) => ({ ...c, id: String(c.id) })))
      setCategories(((categoryJson as { data?: CategoryOption[] }).data ?? []).map((c) => ({ ...c, id: String(c.id) })))
    })
  }, [])

  /** 行内编辑提交（双击单元格）：字段映射 + PUT 局部更新 */
  const handleCellEdit = useCallback(
    async (row: IncomeBillRow, columnId: string, value: string) => {
      const body: Record<string, unknown> =
        columnId === "amount"
          ? { amount: Number(value) }
          : columnId === "summary"
            ? { summary: value || null }
            : columnId === "receipt_status"
              ? { receipt_status: value }
              : {}
      if (Object.keys(body).length === 0) return
      try {
        const res = await fetch(`/api/income-bills/${row.id}`, {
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
        toast.success(json.message ?? "账单已更新")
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
    setCustomerId("")
    setCategoryId("")
    setReceiptStatus("")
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
      setRefreshKey((k) => k + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除账单失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting])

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
        header: "收入条目",
        cell: ({ row }) => row.original.category?.name ?? "—",
      },
      {
        accessorKey: "amount",
        header: "金额",
        enableSorting: true,
        meta: { align: "right", editable: true, editor: "number" },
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
        meta: {
          editable: true,
          editor: "select",
          editorOptions: [
            { value: "PENDING", label: "未收" },
            { value: "RECEIVED", label: "已收" },
          ],
        },
        cell: ({ row }) => <ReceiptBadge status={row.original.receipt_status} />,
      },
      {
        accessorKey: "summary",
        header: "摘要",
        meta: { editable: true, editor: "text" },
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
        meta: { pin: "right" },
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
          }}
          className="h-9 w-36"
          aria-label="账单日期止"
        />
        <SelectWithClear
          value={customerId || null}
          onValueChange={(v) => {
            setCustomerId(v ?? "")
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
          }}
          className="h-9 w-40"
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
        <Select
          value={receiptStatus || "ALL"}
          onValueChange={(v) => {
            setReceiptStatus(v === "ALL" ? "" : v)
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
        url="/api/income-bills"
        query={query}
        defaultSort={{ field: "bill_date", order: "desc" }}
        refreshKey={refreshKey}
        onRowsChange={setRows}
        onCellEdit={canWrite ? handleCellEdit : undefined}
        errorText="查询账单失败"
        emptyText="暂无账单，点击「新增账单」录入第一笔收入"
        footer={
          rows.length > 0 ? (
            <TableRow className="total-rule-strong">
              <TableCell colSpan={4} className="text-left font-medium">
                本页合计
              </TableCell>
              <TableCell className="text-right font-mono font-semibold tabular-nums">
                {formatAmount(pageTotal)}
              </TableCell>
              <TableCell colSpan={2 + (canWrite ? 1 : 0)} />
            </TableRow>
          ) : undefined
        }
      />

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
        onSuccess={() => setRefreshKey((k) => k + 1)}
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
