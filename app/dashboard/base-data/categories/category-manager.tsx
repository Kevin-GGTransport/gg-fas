"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { zodResolver } from "@hookform/resolvers/zod"
import { CornerDownRight, MoreHorizontal, Plus, RotateCcw, Search } from "lucide-react"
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
import { SelectWithClear } from "@/components/ui/select-with-clear"
import { Textarea } from "@/components/ui/textarea"
import { can } from "@/lib/auth/permissions"
import {
  categoryCreateSchema,
  CATEGORY_TYPE_OPTIONS,
  type CategoryCreateInput,
} from "@/lib/validations/category"

interface CategoryRow {
  id: string
  name: string
  parent_id: string | null
  category_type: string
  sort_order: number
  status: string
  remark: string | null
}

/** 树形展平后的行（level 用于缩进，childCount 用于父行提示） */
interface FlatRow extends CategoryRow {
  level: number
  childCount: number
}

const CATEGORY_TYPE_LABELS: Record<string, string> = {
  EXPENSE: "支出",
  INCOME: "收入",
}

export function CategoryManager() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "base-data", "write")

  const [list, setList] = useState<CategoryRow[]>([])
  const [loading, setLoading] = useState(true)

  // 筛选
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState("ALL")

  // 弹窗
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CategoryRow | null>(null)
  /** 新增子类目时的父类目预填 */
  const [presetParent, setPresetParent] = useState<CategoryRow | null>(null)
  const [deleting, setDeleting] = useState<CategoryRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const fetchCategories = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/categories?status=all&unlimited=true")
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(json.error ?? "查询失败")
      }
      const json = (await res.json()) as { data: CategoryRow[] }
      setList(json.data.map((c) => ({ ...c, id: String(c.id), parent_id: c.parent_id != null ? String(c.parent_id) : null })))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询类目失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 初始加载同步置 loading 再拉数，属预期级联渲染
    void fetchCategories()
  }, [fetchCategories])

  /** 收集某类目的全部后代 ID（防环：编辑时排除可选父） */
  const collectDescendants = useCallback((rootId: string): Set<string> => {
    const childrenMap = new Map<string, string[]>()
    for (const c of list) {
      if (c.parent_id != null) {
        const arr = childrenMap.get(c.parent_id) ?? []
        arr.push(c.id)
        childrenMap.set(c.parent_id, arr)
      }
    }
    const result = new Set<string>()
    const stack = [rootId]
    while (stack.length > 0) {
      const current = stack.pop()!
      for (const childId of childrenMap.get(current) ?? []) {
        if (!result.has(childId)) {
          result.add(childId)
          stack.push(childId)
        }
      }
    }
    return result
  }, [list])

  /** 树形展平：父类目 → 子类目缩进一级 */
  const rows = useMemo<FlatRow[]>(() => {
    const byParent = new Map<string, CategoryRow[]>()
    const parents: CategoryRow[] = []
    for (const c of list) {
      if (c.parent_id == null) {
        parents.push(c)
      } else {
        const arr = byParent.get(c.parent_id) ?? []
        arr.push(c)
        byParent.set(c.parent_id, arr)
      }
    }
    const cmp = (a: CategoryRow, b: CategoryRow) =>
      a.sort_order - b.sort_order || Number(a.id) - Number(b.id)

    const flat: FlatRow[] = []
    for (const parent of [...parents].sort(cmp)) {
      const children = (byParent.get(parent.id) ?? []).sort(cmp)
      flat.push({ ...parent, level: 0, childCount: children.length })
      for (const child of children) {
        flat.push({ ...child, level: 1, childCount: 0 })
      }
    }
    // 孤儿类目（父被删但 parent_id 残留等异常）兜底展示
    const inTree = new Set(flat.map((r) => r.id))
    for (const c of list) {
      if (!inTree.has(c.id)) flat.push({ ...c, level: 0, childCount: 0 })
    }

    // 筛选
    return flat.filter((r) => {
      if (typeFilter !== "ALL" && r.category_type !== typeFilter) return false
      if (search.trim() && !r.name.includes(search.trim())) return false
      return true
    })
  }, [list, search, typeFilter])

  const handleReset = useCallback(() => {
    setSearch("")
    setTypeFilter("ALL")
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/categories/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "类目已删除")
      setDeleting(null)
      void fetchCategories()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除类目失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchCategories])

  const columns = useMemo<ColumnDef<FlatRow, unknown>[]>(() => {
    const cols: ColumnDef<FlatRow, unknown>[] = [
      {
        accessorKey: "name",
        header: "类目名称",
        cell: ({ row }) =>
          row.original.level > 0 ? (
            <span className="flex items-center gap-1 pl-6 text-muted-foreground">
              <CornerDownRight className="size-3.5 text-muted-foreground/50" />
              {row.original.name}
            </span>
          ) : (
            <span className="font-medium">{row.original.name}</span>
          ),
      },
      {
        accessorKey: "category_type",
        header: "类型",
        cell: ({ row }) => (
          <Badge variant="secondary">
            {CATEGORY_TYPE_LABELS[row.original.category_type] ?? row.original.category_type}
          </Badge>
        ),
      },
      {
        accessorKey: "sort_order",
        header: "排序",
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.sort_order}</span>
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
              <Button variant="ghost" size="icon" className="size-8" aria-label="类目操作">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {row.original.level === 0 && (
                <DropdownMenuItem
                  onClick={() => {
                    setEditing(null)
                    setPresetParent(row.original)
                    setFormOpen(true)
                  }}
                >
                  新增子类目
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => {
                  setPresetParent(null)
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
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索类目名称"
            className="h-9 w-52 pl-8"
          />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="h-9 w-32">
            <SelectValue placeholder="类型" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部类型</SelectItem>
            {CATEGORY_TYPE_OPTIONS.map((t) => (
              <SelectItem key={t} value={t}>
                {CATEGORY_TYPE_LABELS[t]}
              </SelectItem>
            ))}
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
              setPresetParent(null)
              setFormOpen(true)
            }}
          >
            <Plus className="mr-1 size-4" />
            新增类目
          </Button>
        )}
      </div>

      {/* 树形表格 */}
      <DataTable
        columns={columns}
        data={rows}
        loading={loading}
        emptyText="暂无类目，点击「新增类目」建立收入/支出类目树"
      />
      <p className="px-1 text-xs text-muted-foreground">
        记账挂最底层类目；编辑时可随时调整归属（改父类目）。
      </p>

      {/* 新增 / 编辑弹窗 */}
      <CategoryFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditing(null)
            setPresetParent(null)
          }
        }}
        category={editing}
        presetParent={presetParent}
        allCategories={list}
        collectDescendants={collectDescendants}
        onSuccess={() => void fetchCategories()}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除类目</DialogTitle>
            <DialogDescription>
              确定删除「{deleting?.name}」吗？有子类目或已被账单/支出引用的类目无法删除。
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

/** 新增 / 编辑类目弹窗（支持改父调整归属） */
function CategoryFormDialog({
  open,
  onOpenChange,
  category,
  presetParent,
  allCategories,
  collectDescendants,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  category: CategoryRow | null
  /** 「新增子类目」入口的父类目预填 */
  presetParent: CategoryRow | null
  allCategories: CategoryRow[]
  collectDescendants: (rootId: string) => Set<string>
  onSuccess: () => void
}) {
  const [submitting, setSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CategoryCreateInput>({
    resolver: zodResolver(categoryCreateSchema),
    defaultValues: {
      name: "",
      category_type: undefined as unknown as CategoryCreateInput["category_type"],
      parent_id: null,
      sort_order: 10,
      status: "active",
      remark: "",
    },
  })

  useEffect(() => {
    if (!open) return
    if (category) {
      reset({
        name: category.name,
        category_type: category.category_type as CategoryCreateInput["category_type"],
        parent_id: category.parent_id != null ? Number(category.parent_id) : null,
        sort_order: category.sort_order,
        status: category.status as CategoryCreateInput["status"],
        remark: category.remark ?? "",
      })
    } else {
      reset({
        name: "",
        category_type: presetParent
          ? (presetParent.category_type as CategoryCreateInput["category_type"])
          : (undefined as unknown as CategoryCreateInput["category_type"]),
        parent_id: presetParent ? Number(presetParent.id) : null,
        sort_order: 10,
        status: "active",
        remark: "",
      })
    }
  }, [open, category, presetParent, reset])

  const currentType = watch("category_type")

  /** 可选父类目：同类型、非自身、非自身后代（防环） */
  const parentOptions = useMemo(() => {
    const exclude = new Set<string>()
    if (category) {
      exclude.add(category.id)
      for (const id of collectDescendants(category.id)) exclude.add(id)
    }
    return allCategories.filter((c) => c.category_type === currentType && !exclude.has(c.id))
  }, [allCategories, category, collectDescendants, currentType])

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const res = await fetch(category ? `/api/categories/${category.id}` : "/api/categories", {
        method: category ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          parent_id: values.parent_id ?? null,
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
      toast.success(category ? "类目已更新" : "类目已创建")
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
          <DialogTitle>{category ? "编辑类目" : presetParent ? "新增子类目" : "新增类目"}</DialogTitle>
          <DialogDescription>
            {presetParent ? `父类目：${presetParent.name}` : "顶层类目不选父类目"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>类目类型 *</Label>
              <Controller
                control={control}
                name="category_type"
                render={({ field }) => (
                  <Select
                    value={field.value ?? ""}
                    onValueChange={(v) => {
                      field.onChange(v)
                      // 类型切换后清空父类目（父子类型必须一致）
                      setValue("parent_id", null)
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择类型" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORY_TYPE_OPTIONS.map((t) => (
                        <SelectItem key={t} value={t}>
                          {CATEGORY_TYPE_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.category_type && (
                <p className="text-xs text-destructive">{errors.category_type.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">类目名称 *</Label>
              <Input id="name" placeholder="如：油费" {...register("name")} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label>父类目（可调整归属）</Label>
              <Controller
                control={control}
                name="parent_id"
                render={({ field }) => (
                  <SelectWithClear
                    value={field.value != null ? field.value : null}
                    onValueChange={(v) => field.onChange(v ? Number(v) : null)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="不选则为顶层类目" />
                    </SelectTrigger>
                    <SelectContent>
                      {parentOptions.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </SelectWithClear>
                )}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="sort_order">排序 *</Label>
              <Input
                id="sort_order"
                type="number"
                min="0"
                step="1"
                {...register("sort_order", { valueAsNumber: true })}
              />
              {errors.sort_order && (
                <p className="text-xs text-destructive">{errors.sort_order.message}</p>
              )}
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
