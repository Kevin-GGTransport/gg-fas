"use client"

import * as React from "react"
import {
  type ColumnDef,
  type RowData,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table"
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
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
  }
}

export interface DataTableSortState {
  field: string
  order: "asc" | "desc"
}

interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[]
  data: TData[]
  loading?: boolean
  emptyText?: string
  /** 服务端排序状态 */
  sort?: DataTableSortState
  /** 点击可排序表头时上抛字段名 */
  onSortChange?: (field: string) => void
}

/**
 * 精简数据表格内核：TanStack Table + 服务端分页/排序
 * （列显隐、视图管理、列宽拖拽等均不在本组件范围内）
 */
export function DataTable<TData>({
  columns,
  data,
  loading = false,
  emptyText = "暂无数据",
  sort,
  onSortChange,
}: DataTableProps<TData>) {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
  })

  return (
    <div className="overflow-hidden rounded-md border">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="bg-muted/50 hover:bg-muted/50">
              {headerGroup.headers.map((header) => {
                const sortable = header.column.getCanSort() && !!onSortChange
                const align = header.column.columnDef.meta?.align ?? "left"
                return (
                  <TableHead
                    key={header.id}
                    className={cn(
                      "h-10 text-xs font-medium uppercase tracking-wider text-muted-foreground",
                      align === "right" && "text-right"
                    )}
                  >
                    {header.isPlaceholder ? null : sortable ? (
                      <button
                        type="button"
                        onClick={() => onSortChange?.(header.column.id)}
                        className={cn(
                          "flex items-center gap-1 outline-none",
                          align === "right" && "ml-auto",
                          sort?.field === header.column.id && "text-foreground"
                        )}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sort?.field === header.column.id ? (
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
        <TableBody>
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={`skeleton-${i}`}>
                {columns.map((_c, j) => (
                  <TableCell key={j}>
                    <Skeleton className="h-5 w-full max-w-24" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => {
                  const align = cell.column.columnDef.meta?.align ?? "left"
                  return (
                    <TableCell
                      key={cell.id}
                      className={cn(align === "right" && "text-right")}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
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
      </Table>
    </div>
  )
}
