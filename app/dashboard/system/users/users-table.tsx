"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { zodResolver } from "@hookform/resolvers/zod"
import { MoreHorizontal, Plus, RotateCcw, Search, ShieldCheck } from "lucide-react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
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
import { ROLE_LABELS } from "@/lib/auth/permissions"
import {
  userCreateSchema,
  USER_ROLE_OPTIONS,
  type UserCreateInput,
} from "@/lib/validations/user"

interface UserRow {
  id: string
  username: string
  full_name: string | null
  role: string
  status: string
  updated_at: string
}

const PAGE_SIZE = 20

export function UsersTable({ currentUserId }: { currentUserId: string }) {
  const [data, setData] = useState<UserRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)

  // 筛选
  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")

  // 弹窗
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [deleting, setDeleting] = useState<UserRow | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      })
      if (search.trim()) params.set("search", search.trim())
      if (roleFilter) params.set("role", roleFilter)
      if (statusFilter) params.set("status", statusFilter)

      const res = await fetch(`/api/users?${params.toString()}`)
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(json.error ?? "查询失败")
      }
      const json = (await res.json()) as {
        data: UserRow[]
        pagination: { total: number; totalPages: number }
      }
      setData(json.data.map((u) => ({ ...u, id: String(u.id) })))
      setTotal(json.pagination.total)
      setTotalPages(json.pagination.totalPages)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询用户失败")
    } finally {
      setLoading(false)
    }
  }, [page, search, roleFilter, statusFilter])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 筛选/分页变更后同步置 loading 再拉数，属预期级联渲染
    void fetchUsers()
  }, [fetchUsers])

  const handleReset = useCallback(() => {
    setSearch("")
    setRoleFilter("")
    setStatusFilter("")
    setPage(1)
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/users/${deleting.id}`, { method: "DELETE" })
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(json.error ?? "删除失败")
      }
      toast.success(json.message ?? "用户已删除")
      setDeleting(null)
      void fetchUsers()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除用户失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchUsers])

  const columns = useMemo<ColumnDef<UserRow, unknown>[]>(() => [
    {
      accessorKey: "username",
      header: "用户名",
      cell: ({ row }) => (
        <span className="flex items-center gap-2 font-mono text-xs">
          {row.original.username}
          {row.original.id === currentUserId && (
            <span className="rounded bg-primary/10 px-1 text-[10px] text-primary">当前</span>
          )}
        </span>
      ),
    },
    {
      accessorKey: "full_name",
      header: "姓名",
      cell: ({ row }) => row.original.full_name ?? "—",
    },
    {
      accessorKey: "role",
      header: "角色",
      cell: ({ row }) => (
        <Badge
          variant="secondary"
          className={row.original.role === "SUPER_ADMIN" ? "border border-primary/40 text-primary" : ""}
        >
          {row.original.role === "SUPER_ADMIN" && <ShieldCheck className="mr-1 size-3" />}
          {ROLE_LABELS[row.original.role] ?? row.original.role}
        </Badge>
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
      accessorKey: "updated_at",
      header: "更新时间",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.updated_at?.slice(0, 10) ?? "—"}
        </span>
      ),
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label="用户操作">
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
            {row.original.id !== currentUserId && (
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => setDeleting(row.original)}
              >
                删除
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ], [currentUserId])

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
            placeholder="搜索用户名 / 姓名"
            className="h-9 w-52 pl-8"
          />
        </div>
        <Select
          value={roleFilter || "ALL"}
          onValueChange={(v) => {
            setRoleFilter(v === "ALL" ? "" : v)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-32">
            <SelectValue placeholder="角色" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部角色</SelectItem>
            {USER_ROLE_OPTIONS.map((r) => (
              <SelectItem key={r} value={r}>
                {ROLE_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={statusFilter || "ALL"}
          onValueChange={(v) => {
            setStatusFilter(v === "ALL" ? "" : v)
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

        <Button
          size="sm"
          className="ml-auto h-9"
          onClick={() => {
            setEditing(null)
            setFormOpen(true)
          }}
        >
          <Plus className="mr-1 size-4" />
          新增用户
        </Button>
      </div>

      {/* 表格 */}
      <DataTable
        columns={columns}
        data={data}
        loading={loading}
        emptyText="暂无用户"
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
      <UserFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        user={editing}
        isSelf={editing != null && editing.id === currentUserId}
        onSuccess={() => void fetchUsers()}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除用户</DialogTitle>
            <DialogDescription>
              确定删除「{deleting?.username}
              {deleting?.full_name ? `（${deleting.full_name}）` : ""}」吗？该用户将无法登录。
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

/** 新增 / 编辑用户弹窗（创建必填密码；编辑可留空表示不改） */
function UserFormDialog({
  open,
  onOpenChange,
  user,
  isSelf,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: UserRow | null
  isSelf: boolean
  onSuccess: () => void
}) {
  const [submitting, setSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<UserCreateInput>({
    resolver: zodResolver(userCreateSchema),
    defaultValues: {
      username: "",
      password: undefined as unknown as string,
      full_name: "",
      role: "VIEWER",
      status: "active",
    },
  })

  useEffect(() => {
    if (!open) return
    if (user) {
      reset({
        username: user.username,
        password: undefined as unknown as string,
        full_name: user.full_name ?? "",
        role: user.role as UserCreateInput["role"],
        status: user.status as UserCreateInput["status"],
      })
    } else {
      reset({
        username: "",
        password: undefined as unknown as string,
        full_name: "",
        role: "VIEWER",
        status: "active",
      })
    }
  }, [open, user, reset])

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const res = await fetch(user ? `/api/users/${user.id}` : "/api/users", {
        method: user ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: values.username,
          // 编辑时密码留空 = 不修改
          password: values.password || undefined,
          full_name: values.full_name || null,
          role: values.role,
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
      toast.success(user ? "用户已更新" : "用户已创建")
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
          <DialogTitle>{user ? "编辑用户" : "新增用户"}</DialogTitle>
          <DialogDescription>
            {user
              ? "密码留空表示不修改；不能修改自己的角色、不能停用自己。"
              : "创建后即可用该账号登录；角色决定可见模块与操作权限。"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="username">用户名 *</Label>
              <Input
                id="username"
                placeholder="字母 / 数字 / _ -"
                {...register("username")}
                disabled={!!user}
              />
              {errors.username && (
                <p className="text-xs text-destructive">{errors.username.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{user ? "重置密码（留空不改）" : "密码 *"}</Label>
              <Input
                id="password"
                type="password"
                placeholder={user ? "留空表示不修改" : "至少 6 位"}
                autoComplete="new-password"
                {...register("password")}
              />
              {errors.password && (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="full_name">姓名</Label>
              <Input id="full_name" placeholder="真实姓名（可空）" {...register("full_name")} />
            </div>

            <div className="space-y-2">
              <Label>角色 *</Label>
              <Controller
                control={control}
                name="role"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isSelf}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {USER_ROLE_OPTIONS.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {isSelf && (
                <p className="text-xs text-muted-foreground">不能修改自己的角色</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>状态 *</Label>
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isSelf}>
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
              {isSelf && (
                <p className="text-xs text-muted-foreground">不能停用自己的账号</p>
              )}
            </div>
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
