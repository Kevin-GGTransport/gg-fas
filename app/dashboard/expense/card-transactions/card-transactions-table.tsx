"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import {
  ArrowDownToLine,
  CheckCheck,
  CreditCard,
  Fuel,
  MoreHorizontal,
  RotateCcw,
  Search,
} from "lucide-react"
import { toast } from "sonner"
import { useCurrentUser } from "@/components/dashboard-layout"
import { DataTable } from "@/components/data-table"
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
import { TableCell, TableRow } from "@/components/ui/table"
import { can } from "@/lib/auth/permissions"
import { formatAmount } from "@/lib/format"
import { CardGenerateDialog, CardImportDialog } from "./card-dialogs"

interface CardTxnRow {
  id: string
  account_id: string
  txn_date: string | null
  post_date: string
  card_no: string | null
  merchant_name: string | null
  txn_type: string | null
  amount: string
  currency: string
  summary: string | null
  expense_id: string | null
  account: { id: string; name: string; account_type: string } | null
}

interface AccountOption {
  id: string
  name: string
  account_type: string
}

/** 卡类别徽章：油卡（账户 FUEL_CARD）/ 普通信用卡（账户 CREDIT_CARD） */
function CardTypeBadge({ type }: { type: string | undefined }) {
  if (type === "FUEL_CARD") {
    return (
      <span className="inline-flex items-center gap-1 rounded-[2px] border border-warning/50 bg-warning/10 px-1.5 py-0.5 text-[11px] text-warning">
        <Fuel className="size-3" />
        油卡
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[2px] border bg-muted/60 px-1.5 py-0.5 text-[11px] text-muted-foreground">
      <CreditCard className="size-3" />
      普通信用卡
    </span>
  )
}

export function CardTransactionsTable() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "expense", "write")

  // 当前页行数据（多选 / 本页合计用）+ 取数刷新键
  const [rows, setRows] = useState<CardTxnRow[]>([])
  const [refreshKey, setRefreshKey] = useState(0)

  // 筛选
  const [search, setSearch] = useState("")
  const [accountId, setAccountId] = useState("")
  const [cardType, setCardType] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [status, setStatus] = useState("")

  // 下拉数据源
  const [accounts, setAccounts] = useState<AccountOption[]>([])

  // 多选（正金额 + 未核算可生成支出）
  const [selected, setSelected] = useState<Set<string>>(new Set())

  // 弹窗
  const [importOpen, setImportOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [deleting, setDeleting] = useState<CardTxnRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  /** 查询参数（DataTable 内部取数 + 分页 + 排序） */
  const query = useMemo(
    () => ({
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(accountId ? { account_id: accountId } : {}),
      ...(cardType ? { account_type: cardType } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
      ...(status ? { status } : {}),
    }),
    [search, accountId, cardType, dateFrom, dateTo, status]
  )

  /** 行数据到达：同步给选中集与本页合计 */
  const handleRowsChange = useCallback((nextRows: CardTxnRow[]) => {
    setRows(nextRows)
    setSelected(new Set())
  }, [])

  /** 本页金额合计（KDesign 式合计行） */
  const pageTotal = useMemo(() => rows.reduce((sum, r) => sum + Number(r.amount), 0), [rows])

  useEffect(() => {
    void fetch("/api/accounts?status=active&unlimited=true")
      .then((r) => r.json())
      .then((accountJson) => {
        setAccounts(
          ((accountJson as { data?: AccountOption[] }).data ?? [])
            .map((a) => ({ ...a, id: String(a.id) }))
            // 卡流水只挂信用卡 / 加油卡账户，下拉不混入现金 / 支票户
            .filter((a) => a.account_type === "CREDIT_CARD" || a.account_type === "FUEL_CARD")
        )
      })
  }, [])

  const selectableRows = useMemo(
    () => rows.filter((t) => Number(t.amount) > 0 && t.expense_id == null),
    [rows]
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
    () => rows.filter((t) => selected.has(t.id)).reduce((sum, t) => sum + Number(t.amount), 0),
    [rows, selected]
  )

  /** 行内编辑提交（双击单元格）：描述性字段局部更新（金额/日期属账单原文不开放） */
  const handleCellEdit = useCallback(
    async (row: CardTxnRow, columnId: string, value: string) => {
      const fields = ["card_no", "merchant_name", "txn_type", "summary"]
      if (!fields.includes(columnId)) return
      try {
        const res = await fetch(`/api/card-transactions/${row.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [columnId]: value || null }),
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
        toast.success(json.message ?? "流水已更新")
        setRefreshKey((k) => k + 1)
      } catch {
        toast.error("网络异常，请稍后重试")
      }
    },
    []
  )

  const handleReset = useCallback(() => {
    setSearch("")
    setAccountId("")
    setCardType("")
    setDateFrom("")
    setDateTo("")
    setStatus("")
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/card-transactions/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "流水已删除")
      setDeleting(null)
      setRefreshKey((k) => k + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除流水失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting])

  const columns = useMemo<ColumnDef<CardTxnRow, unknown>[]>(() => {
    const cols: ColumnDef<CardTxnRow, unknown>[] = []

    if (canWrite) {
      cols.push({
        id: "select",
        meta: { pin: "left" },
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
          const selectable = Number(row.original.amount) > 0 && row.original.expense_id == null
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
        header: "记账日",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.post_date}</span>
        ),
      },
      {
        accessorKey: "txn_date",
        header: "交易日",
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {row.original.txn_date ?? "—"}
          </span>
        ),
      },
      {
        id: "account",
        header: "卡账户",
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5">
            <CreditCard className="size-3.5 text-muted-foreground" />
            {row.original.account?.name ?? "—"}
          </span>
        ),
      },
      {
        id: "category",
        header: "类别",
        cell: ({ row }) => <CardTypeBadge type={row.original.account?.account_type} />,
      },
      {
        accessorKey: "card_no",
        header: "卡号",
        meta: { editable: true, editor: "text" },
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.card_no ?? "—"}</span>
        ),
      },
      {
        accessorKey: "merchant_name",
        header: "商户名称",
        meta: { editable: true, editor: "text" },
        cell: ({ row }) => (
          <span className="block max-w-44 truncate text-sm" title={row.original.merchant_name ?? ""}>
            {row.original.merchant_name ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "txn_type",
        header: "交易类型",
        meta: { editable: true, editor: "text" },
        cell: ({ row }) => row.original.txn_type ?? "—",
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
        accessorKey: "summary",
        header: "摘要",
        meta: { editable: true, editor: "text" },
        cell: ({ row }) => (
          <span className="block max-w-40 truncate text-sm" title={row.original.summary ?? ""}>
            {row.original.summary ?? "—"}
          </span>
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
        meta: { pin: "right" },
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
            }}
            placeholder="搜索商户 / 卡号 / 摘要"
            className="h-9 w-48 pl-8"
          />
        </div>
        <SelectWithClear
          value={accountId || null}
          onValueChange={(v) => {
            setAccountId(v ?? "")
          }}
        >
          <SelectTrigger className="h-9 w-44">
            <SelectValue placeholder="全部卡账户" />
          </SelectTrigger>
          <SelectContent>
            {accounts.map((a) => (
              <SelectItem key={a.id} value={String(a.id)}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </SelectWithClear>
        <Select
          value={cardType || "ALL"}
          onValueChange={(v) => {
            setCardType(v === "ALL" ? "" : v)
          }}
        >
          <SelectTrigger className="h-9 w-32">
            <SelectValue placeholder="类别" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部类别</SelectItem>
            <SelectItem value="CREDIT_CARD">普通信用卡</SelectItem>
            <SelectItem value="FUEL_CARD">油卡</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value)
          }}
          className="h-9 w-36"
          aria-label="记账日起"
        />
        <span className="text-xs text-muted-foreground">至</span>
        <Input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value)
          }}
          className="h-9 w-36"
          aria-label="记账日止"
        />
        <Select
          value={status || "ALL"}
          onValueChange={(v) => {
            setStatus(v === "ALL" ? "" : v)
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
              <CreditCard className="mr-1 size-4" />
              导入账单
            </Button>
          </div>
        )}
      </div>

      {/* 批量生成支出条 */}
      {canWrite && selected.size > 0 && (
        <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 px-4 py-2">
          <p className="text-sm">
            已选 <span className="font-mono font-semibold">{selected.size}</span> 笔流水，合计{" "}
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
        url="/api/card-transactions"
        query={query}
        defaultSort={{ field: "post_date", order: "desc" }}
        refreshKey={refreshKey}
        transformRow={(t) => ({ ...t, id: String(t.id) })}
        onRowsChange={handleRowsChange}
        onCellEdit={canWrite ? handleCellEdit : undefined}
        errorText="查询流水失败"
        emptyText="暂无流水，点击「导入账单」导入信用卡账单"
        totalUnit="条"
        footer={
          rows.length > 0 ? (
            <TableRow className="total-rule-strong">
              <TableCell colSpan={8} className="text-left font-medium">
                本页合计
              </TableCell>
              <TableCell className="text-right font-mono font-semibold tabular-nums">
                {formatAmount(pageTotal)}
              </TableCell>
              <TableCell colSpan={1 + (canWrite ? 2 : 0)} />
            </TableRow>
          ) : undefined
        }
      />

      {/* 弹窗组 */}
      <CardImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        accounts={accounts}
        onSuccess={() => setRefreshKey((k) => k + 1)}
      />
      <CardGenerateDialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        selectedIds={Array.from(selected)}
        selectedCount={selected.size}
        selectedAmount={selectedTotalAmount}
        onSuccess={() => setRefreshKey((k) => k + 1)}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除流水</DialogTitle>
            <DialogDescription>
              确定删除 {deleting?.post_date} 的流水（
              {deleting ? formatAmount(deleting.amount) : ""}
              {deleting?.currency}）吗？已生成支出的流水无法删除。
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
