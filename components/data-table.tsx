"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  type ColumnDef,
  type RowData,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table"
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** 单元格对齐（金额等数字列用 right） */
    align?: "left" | "right"
    /** 固定列：钉在表格左/右边缘（KDesign 式）。边缘单列可直接用；多列连续钉住时靠内的列需配 width */
    pin?: "left" | "right"
    /** 列宽（px） */
    width?: number
    /** 双击单元格进入行内编辑（需配 onCellEdit） */
    editable?: boolean
    /** 编辑器类型：text / number / select */
    editor?: "text" | "number" | "select"
    /** select 编辑器的选项 */
    editorOptions?: { value: string; label: string }[]
  }
}

export interface DataTableSortState {
  field: string
  order: "asc" | "desc"
}

/** 列表接口统一返回结构 */
interface ListResponse<TData> {
  data: TData[]
  pagination: { total: number; totalPages: number }
}

interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[]

  // ── 受控模式：直接给行数据（如条目树），不取数、无分页 ──
  data?: TData[]
  loading?: boolean

  // ── 智能模式：给 API 地址，组件内部取数 + 服务端分页 + 排序 ──
  url?: string
  /** 筛选参数（建议 useMemo 包裹）；变化后自动回第一页并重新取数 */
  query?: Record<string, string>
  /** 初始排序；传入后表头才出现排序按钮 */
  defaultSort?: DataTableSortState
  pageSize?: number
  /** 递增即重新取数：新增 / 编辑 / 删除成功后 +1 即可 */
  refreshKey?: number
  /** 行规整（如 Prisma 数字 id → string） */
  transformRow?: (row: TData) => TData
  /** 取数成功后回抛当前页行数据（外部维护选中集、本页合计等派生状态） */
  onRowsChange?: (rows: TData[]) => void
  /** 行内编辑提交（列 meta.editable 双击触发；金额等类型由调用方转换） */
  onCellEdit?: (row: TData, columnId: string, value: string) => void | Promise<void>

  // ── 展示 ──
  /** 空数据文案 */
  emptyText?: string
  /** 取数失败兜底文案 */
  errorText?: string
  /** 表尾合计行：传 <TableRow>…</TableRow>（会计双线样式由调用方给行加 total-rule-strong） */
  footer?: React.ReactNode
  /** 智能模式总数单位（笔 / 条 / 个） */
  totalUnit?: string
  /** 表体滚动区最大高度，默认 65vh；传 false 不限高（表头仍随横向滚动固定） */
  scrollY?: string | false
  className?: string
}

/** 列定义 id（与 TanStack column.id 取值规则一致） */
function columnDefId<TData>(column: ColumnDef<TData, unknown>): string | undefined {
  if (column.id != null) return column.id
  if ("accessorKey" in column && typeof column.accessorKey === "string") {
    return column.accessorKey
  }
  return undefined
}

/**
 * 财务表格内核（KDesign 式）：
 * - 智能模式：url + query + defaultSort + refreshKey，内部完成取数、服务端分页排序、翻页条
 * - 受控模式：直接传 data（条目树等本地数据）
 * - 表头吸顶、固定列（meta.pin）、表尾合计（footer）、骨架屏与空态
 */
export function DataTable<TData>({
  columns,
  data,
  loading: controlledLoading = false,
  url,
  query,
  defaultSort,
  pageSize = 20,
  refreshKey = 0,
  transformRow,
  onRowsChange,
  onCellEdit,
  emptyText = "暂无数据",
  errorText,
  footer,
  totalUnit = "笔",
  scrollY = "65vh",
  className,
}: DataTableProps<TData>) {
  const smart = url != null

  // ── 智能模式状态 ──
  const [rows, setRows] = useState<TData[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<DataTableSortState>(
    defaultSort ?? { field: "", order: "desc" }
  )
  const [loading, setLoading] = useState(true)

  // ── 行内编辑状态（双击进入，Enter / 失焦提交，Esc 取消）──
  const [editing, setEditing] = useState<{ rowId: string; columnId: string } | null>(null)
  const [editValue, setEditValue] = useState("")

  // ── Excel 式选中格：方向键导航，Enter/F2 进编辑，键入即替换 ──
  const [selection, setSelection] = useState<{ rowKey: string; columnId: string } | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  /** 提交锁：输入框卸载会触发 blur，旧闭包里 editing 仍非空，防止二次提交 */
  const commitLockRef = useRef(false)

  // query 序列化为稳定 key：既免对象身份抖动引发重复取数，又可作为 effect 依赖
  const queryKey = useMemo(() => JSON.stringify(query ?? {}), [query])

  // 回调走 ref：父组件传内联函数也不会触发重复取数
  const transformRowRef = useRef(transformRow)
  transformRowRef.current = transformRow
  const onRowsChangeRef = useRef(onRowsChange)
  onRowsChangeRef.current = onRowsChange

  // 筛选条件变化 → 回第一页（旧请求由 AbortController 取消，最终只保留正确请求）
  useEffect(() => {
    setPage(1)
  }, [queryKey])

  // ── 取数 ──
  useEffect(() => {
    if (url == null) return
    const controller = new AbortController()
    const filters = queryKey === "{}" ? {} : (JSON.parse(queryKey) as Record<string, string>)
    const params = new URLSearchParams({
      page: String(page),
      limit: String(pageSize),
    })
    if (sort.field) {
      params.set("sort", sort.field)
      params.set("order", sort.order)
    }
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value)
    }

    const run = async () => {
      setLoading(true)
      try {
        const res = await fetch(`${url}?${params.toString()}`, { signal: controller.signal })
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string }
          throw new Error(json.error ?? "查询失败")
        }
        const json = (await res.json()) as ListResponse<TData>
        const nextRows = transformRowRef.current
          ? json.data.map(transformRowRef.current)
          : json.data
        setRows(nextRows)
        setTotal(json.pagination.total)
        setTotalPages(json.pagination.totalPages)
        onRowsChangeRef.current?.(nextRows)
        // 删除末页最后一行后收敛页码，避免停在空页
        if (nextRows.length === 0 && page > 1) {
          setPage(1)
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
        toast.error(error instanceof Error ? error.message : (errorText ?? "查询失败"))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void run()
    return () => controller.abort()
  }, [url, queryKey, page, pageSize, sort.field, sort.order, refreshKey, errorText])

  /** 点击可排序表头：同列翻转方向，换列默认降序，并回第一页 */
  const handleSortChange = useCallback((field: string) => {
    setSort((prev) =>
      prev.field === field
        ? { field, order: prev.order === "asc" ? "desc" : "asc" }
        : { field, order: "desc" }
    )
    setPage(1)
  }, [])

  // ── 固定列：偏移与阴影边界 ──
  const pinOffsets = useMemo(() => {
    const offsets = new Map<string, number>()
    let left = 0
    for (const column of columns) {
      if (column.meta?.pin !== "left") continue
      const id = columnDefId(column)
      if (id == null) continue
      offsets.set(id, left)
      left += column.meta.width ?? 0
    }
    let right = 0
    for (let i = columns.length - 1; i >= 0; i--) {
      const column = columns[i]
      if (column.meta?.pin !== "right") continue
      const id = columnDefId(column)
      if (id == null) continue
      offsets.set(id, right)
      right += column.meta.width ?? 0
    }
    return offsets
  }, [columns])

  const lastLeftPinnedId = useMemo(() => {
    let last: string | undefined
    for (const column of columns) {
      if (column.meta?.pin === "left") last = columnDefId(column)
    }
    return last
  }, [columns])
  const firstRightPinnedId = useMemo(() => {
    for (const column of columns) {
      if (column.meta?.pin === "right") return columnDefId(column)
    }
    return undefined
  }, [columns])
  const hasPinned = lastLeftPinnedId != null || firstRightPinnedId != null

  // 横向滚动时才给固定列加边缘投影（静止时无痕）
  const [scrolledX, setScrolledX] = useState(false)
  const handleScrollX = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const next = e.currentTarget.scrollLeft > 2
    setScrolledX((prev) => (prev === next ? prev : next))
  }, [])

  const effectiveData = smart ? rows : (data ?? [])
  const effectiveLoading = smart ? loading : controlledLoading

  const table = useReactTable({
    data: effectiveData,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    columnResizeMode: "onChange",
  })

  /** 单元格公共样式（表头/表体共用）：对齐 + 钉住偏移 */
  const cellStyle = (
    columnDef: ColumnDef<TData, unknown>,
    columnId: string
  ): React.CSSProperties => {
    const style: React.CSSProperties = {}
    if (columnDef.meta?.width != null) style.width = columnDef.meta.width
    const pin = columnDef.meta?.pin
    if (pin === "left") style.left = pinOffsets.get(columnId) ?? 0
    if (pin === "right") style.right = pinOffsets.get(columnId) ?? 0
    return style
  }

  /** 可编辑列（导航网格的列序） */
  const editableColIds = useMemo(
    () =>
      columns
        .filter((c) => c.meta?.editable)
        .map((c) => columnDefId(c))
        .filter((id): id is string => id != null),
    [columns]
  )
  const rowKeys = useMemo(
    () => effectiveData.map((r) => String((r as Record<string, unknown>).id)),
    [effectiveData]
  )
  const hasEditableGrid =
    smart && !!onCellEdit && editableColIds.length > 0 && rowKeys.length > 0

  /** 进入编辑：带出行原始值（initial 用于「键入即替换」）；同时选中该格 */
  const startEdit = (rowKey: string, columnId: string, raw: unknown, initial?: string) => {
    commitLockRef.current = false
    setEditing({ rowId: rowKey, columnId })
    setEditValue(initial ?? (raw == null ? "" : String(raw)))
    setSelection({ rowKey, columnId })
  }

  /** 选中格按行列移动（Excel 方向键 / Tab），越界停在边缘 */
  const moveSelection = (dRow: number, dCol: number) => {
    if (!selection) return
    const rowIdx = rowKeys.indexOf(selection.rowKey)
    const colIdx = editableColIds.indexOf(selection.columnId)
    if (rowIdx < 0 || colIdx < 0) return
    const nextRow = Math.min(rowKeys.length - 1, Math.max(0, rowIdx + dRow))
    const nextCol = Math.min(editableColIds.length - 1, Math.max(0, colIdx + dCol))
    setSelection({ rowKey: rowKeys[nextRow], columnId: editableColIds[nextCol] })
  }

  /** 提交编辑：值有变化才上抛；move = Excel 的 Enter 落下移 / Tab 落右移 */
  const commitEdit = async (raw: unknown, move?: "down" | "right") => {
    if (!editing || commitLockRef.current) return
    commitLockRef.current = true
    const original = raw == null ? "" : String(raw)
    const next = editValue
    const target = editing
    setEditing(null)
    scrollRef.current?.focus()
    if (move === "down") moveSelection(1, 0)
    if (move === "right") moveSelection(0, 1)
    try {
      if (next === original || !onCellEdit) return
      const row = effectiveData.find(
        (r) => String((r as Record<string, unknown>).id) === target.rowId
      )
      if (!row) return
      await onCellEdit(row, target.columnId, next)
    } finally {
      commitLockRef.current = false
    }
  }

  /** 退出编辑（Esc）：回到导航态并保留选中 */
  const cancelEdit = () => {
    if (!editing) return
    commitLockRef.current = true
    setEditing(null)
    scrollRef.current?.focus()
    requestAnimationFrame(() => {
      commitLockRef.current = false
    })
  }

  /** 网格键盘：非编辑态的方向键 / Enter / F2 / Tab / 键入即替换 */
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing || !hasEditableGrid || !selection) return
    const editable = editableColIds.includes(selection.columnId)
    switch (e.key) {
      case "ArrowUp":
        e.preventDefault(); moveSelection(-1, 0); return
      case "ArrowDown":
        e.preventDefault(); moveSelection(1, 0); return
      case "ArrowLeft":
        e.preventDefault(); moveSelection(0, -1); return
      case "ArrowRight":
        e.preventDefault(); moveSelection(0, 1); return
      case "Tab":
        e.preventDefault(); moveSelection(0, e.shiftKey ? -1 : 1); return
      case "Enter":
      case "F2": {
        if (!editable) return
        e.preventDefault()
        const raw = (effectiveData[rowKeys.indexOf(selection.rowKey)] as Record<string, unknown>)?.[
          selection.columnId
        ]
        startEdit(selection.rowKey, selection.columnId, raw)
        return
      }
      default: {
        // Excel：选中格上直接键入 → 进入编辑并替换内容
        if (!editable || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return
        e.preventDefault()
        startEdit(selection.rowKey, selection.columnId, "", e.key)
      }
    }
  }

  /** 选中变化时滚动跟随（长表格导航不丢格） */
  useEffect(() => {
    if (!selection) return
    const cell = scrollRef.current?.querySelector<HTMLElement>(
      `[data-cell="${selection.rowKey}|${selection.columnId}"]`
    )
    cell?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [selection])

  return (
    <div className={cn("fade-up overflow-hidden rounded-sm border bg-card paper-shadow", className)}>
      <div
        ref={scrollRef}
        tabIndex={hasEditableGrid ? 0 : undefined}
        onKeyDown={handleGridKeyDown}
        className={cn(
          "relative overflow-auto outline-none",
          hasEditableGrid && "focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-border"
        )}
        style={scrollY === false ? undefined : { maxHeight: scrollY }}
        onScroll={hasPinned ? handleScrollX : undefined}
      >
        <Table noWrapper>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const sortable = smart && !!defaultSort && header.column.getCanSort()
                  const align = header.column.columnDef.meta?.align ?? "left"
                  const pin = header.column.columnDef.meta?.pin
                  return (
                    <TableHead
                      key={header.id}
                      style={{
                        ...cellStyle(header.column.columnDef, header.column.id),
                        width:
                          table.getState().columnSizing[header.column.id] ??
                          header.column.columnDef.meta?.width,
                      }}
                      className={cn(
                        "sticky top-0 h-9 bg-secondary text-[11px] font-semibold tracking-wide text-muted-foreground",
                        align === "right" && "text-right",
                        pin === "left" && "left-0 z-30",
                        pin === "right" && "right-0 z-30",
                        pin === "left" &&
                          header.column.id === lastLeftPinnedId &&
                          scrolledX &&
                          "pin-shadow-left",
                        pin === "right" &&
                          header.column.id === firstRightPinnedId &&
                          scrolledX &&
                          "pin-shadow-right"
                      )}
                    >
                      {/* 列宽拖拽把手 */}
                      <span
                        aria-hidden
                        onPointerDown={header.getResizeHandler()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize touch-none select-none bg-border/40 transition-colors hover:bg-cinnabar/70 active:bg-cinnabar"
                      />
                      {header.isPlaceholder ? null : sortable ? (
                        <button
                          type="button"
                          onClick={() => handleSortChange(header.column.id)}
                          className={cn(
                            "flex items-center gap-1 outline-none",
                            align === "right" && "ml-auto",
                            sort.field === header.column.id && "text-foreground"
                          )}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sort.field === header.column.id ? (
                            sort.order === "asc" ? (
                              <ArrowUp className="size-3" />
                            ) : (
                              <ArrowDown className="size-3" />
                            )
                          ) : (
                            <ChevronsUpDown className="size-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        <span>
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </span>
                      )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className="stagger">
            {effectiveLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={`skeleton-${i}`}>
                  {columns.map((column, j) => (
                    <TableCell key={columnDefId(column) ?? j}>
                      <Skeleton className="h-5 w-full max-w-24" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="group row-glide">
                  {row.getVisibleCells().map((cell) => {
                    const align = cell.column.columnDef.meta?.align ?? "left"
                    const pin = cell.column.columnDef.meta?.pin
                    const meta = cell.column.columnDef.meta
                    const editable =
                      !!meta?.editable && !!onCellEdit && !effectiveLoading && smart
                    // 注意：TanStack 的 row.id 默认是行索引，行数据主键需从 original 取
                    const rowKey = String((row.original as Record<string, unknown>).id)
                    const isEditing =
                      editing?.rowId === rowKey && editing?.columnId === cell.column.id
                    const isSelected =
                      editable &&
                      selection?.rowKey === rowKey &&
                      selection?.columnId === cell.column.id
                    const raw = (row.original as Record<string, unknown>)[cell.column.id]
                    return (
                      <TableCell
                        key={cell.id}
                        data-cell={editable ? `${rowKey}|${cell.column.id}` : undefined}
                        style={{
                          ...cellStyle(cell.column.columnDef, cell.column.id),
                          width:
                            table.getState().columnSizing[cell.column.id] ?? meta?.width,
                        }}
                        className={cn(
                          align === "right" && "text-right",
                          editable &&
                            !isSelected &&
                            "cursor-text hover:ring-1 hover:ring-inset hover:ring-cinnabar/30",
                          editable && isSelected && "cursor-text",
                          isSelected &&
                            !isEditing &&
                            "ring-2 ring-inset ring-cinnabar/70 bg-accent/15",
                          pin === "left" &&
                            cn(
                              "sticky left-0 z-10 bg-card group-hover:bg-accent/30",
                              cell.column.id === lastLeftPinnedId &&
                                scrolledX &&
                                "pin-shadow-left"
                            ),
                          pin === "right" &&
                            cn(
                              "sticky right-0 z-10 bg-card group-hover:bg-accent/30",
                              cell.column.id === firstRightPinnedId &&
                                scrolledX &&
                                "pin-shadow-right"
                            )
                        )}
                        onClick={() => {
                          if (editable) {
                            setSelection({ rowKey, columnId: cell.column.id })
                            scrollRef.current?.focus()
                          }
                        }}
                        onDoubleClick={() => {
                          if (editable && !isEditing) startEdit(rowKey, cell.column.id, raw)
                        }}
                      >
                        {isEditing ? (
                          meta?.editor === "select" ? (
                            <select
                              autoFocus
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => void commitEdit(raw)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") cancelEdit()
                                if (e.key === "Enter") void commitEdit(raw, "down")
                                if (e.key === "Tab") {
                                  e.preventDefault()
                                  void commitEdit(raw, "right")
                                }
                              }}
                              className="h-7 w-full rounded-sm border border-cinnabar/50 bg-card px-1 text-sm outline-none"
                            >
                              {(meta?.editorOptions ?? []).map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              autoFocus
                              value={editValue}
                              inputMode={meta?.editor === "number" ? "decimal" : "text"}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => void commitEdit(raw)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") cancelEdit()
                                if (e.key === "Enter") void commitEdit(raw, "down")
                                if (e.key === "Tab") {
                                  e.preventDefault()
                                  void commitEdit(raw, "right")
                                }
                              }}
                              className={cn(
                                "h-7 w-full rounded-sm border border-cinnabar/50 bg-card px-1.5 text-sm outline-none",
                                align === "right" && "text-right font-mono tabular-nums"
                              )}
                            />
                          )
                        ) : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center text-sm text-muted-foreground"
                >
                  {emptyText}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          {footer ? (
            <TableFooter className="bg-card [&>tr]:border-0">{footer}</TableFooter>
          ) : null}
        </Table>
      </div>

      {/* 翻页条（智能模式） */}
      {smart ? (
        <div className="flex items-center justify-between border-t border-border bg-secondary/30 px-3 py-1.5">
          <p className="font-mono text-xs text-muted-foreground">
            共 {total} {totalUnit}
            {hasEditableGrid && (
              <span className="ml-2 hidden font-sans text-[10px] tracking-wide text-muted-foreground/70 sm:inline">
                双击 / Enter 编辑 · 方向键移动 · Tab 右移
              </span>
            )}
          </p>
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
      ) : null}
    </div>
  )
}
