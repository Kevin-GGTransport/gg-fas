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
import { customerCreateSchema, type CustomerCreateInput } from "@/lib/validations/customer"

interface CustomerRow {
  id: string
  code: string
  name: string
  status: string
  remark: string | null
}

const PAGE_SIZE = 20

export function CustomersTable() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "base-data", "write")

  const [data, setData] = useState<CustomerRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)

  // 筛选
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")

  // 弹窗
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CustomerRow | null>(null)
  const [deleting, setDeleting] = useState<CustomerRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const fetchCustomers = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        status: status || "all",
      })
      if (search.trim()) params.set("search", search.trim())

      const res = await fetch(`/api/customers?${params.toString()}`)
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(json.error ?? "查询失败")
      }
      const json = (await res.json()) as {
        data: CustomerRow[]
        pagination: { total: number; totalPages: number }
      }
      setData(json.data.map((c) => ({ ...c, id: String(c.id) })))
      setTotal(json.pagination.total)
      setTotalPages(json.pagination.totalPages)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询客户失败")
    } finally {
      setLoading(false)
    }
  }, [page, search, status])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 筛选/分页变更后同步置 loading 再拉数，属预期级联渲染
    void fetchCustomers()
  }, [fetchCustomers])

  const handleReset = useCallback(() => {
    setSearch("")
    setStatus("")
    setPage(1)
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/customers/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "客户已删除")
      setDeleting(null)
      void fetchCustomers()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除客户失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchCustomers])

  const columns = useMemo<ColumnDef<CustomerRow, unknown>[]>(() => {
    const cols: ColumnDef<CustomerRow, unknown>[] = [
      {
        accessorKey: "code",
        header: "客户代码",
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.code}</span>
        ),
      },
      { accessorKey: "name", header: "客户名称" },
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
          <span className="block max-w-56 truncate text-sm" title={row.original.remark ?? ""}>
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
              <Button variant="ghost" size="icon" className="size-8" aria-label="客户操作">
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
            placeholder="搜索代码 / 名称"
            className="h-9 w-52 pl-8"
          />
        </div>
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
            新增客户
          </Button>
        )}
      </div>

      {/* 表格 */}
      <DataTable
        columns={columns}
        data={data}
        loading={loading}
        emptyText="暂无客户，点击「新增客户」建立客户档案"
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
      <CustomerFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        customer={editing}
        onSuccess={() => void fetchCustomers()}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除客户</DialogTitle>
            <DialogDescription>
              确定删除「{deleting?.name}」吗？已有收入账单的客户无法删除。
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

/** 新增 / 编辑客户弹窗（RHF + Zod） */
function CustomerFormDialog({
  open,
  onOpenChange,
  customer,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  customer: CustomerRow | null
  onSuccess: () => void
}) {
  const [submitting, setSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<CustomerCreateInput>({
    resolver: zodResolver(customerCreateSchema),
    defaultValues: {
      code: "",
      name: "",
      remark: "",
      status: "active",
    },
  })

  useEffect(() => {
    if (!open) return
    if (customer) {
      reset({
        code: customer.code,
        name: customer.name,
        remark: customer.remark ?? "",
        status: customer.status as CustomerCreateInput["status"],
      })
    } else {
      reset({ code: "", name: "", remark: "", status: "active" })
    }
  }, [open, customer, reset])

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const res = await fetch(customer ? `/api/customers/${customer.id}` : "/api/customers", {
        method: customer ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: values.code,
          name: values.name,
          remark: values.remark || null,
          status: values.status,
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
      toast.success(customer ? "客户已更新" : "客户已创建")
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
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{customer ? "编辑客户" : "新增客户"}</DialogTitle>
          <DialogDescription>客户代码全局唯一，收入账单按客户归集。</DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="code">客户代码 *</Label>
              <Input id="code" placeholder="如 C004" {...register("code")} />
              {errors.code && <p className="text-xs text-destructive">{errors.code.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">客户名称 *</Label>
              <Input id="name" placeholder="客户全称" {...register("name")} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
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
