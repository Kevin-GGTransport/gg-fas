"use client"

import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { zodResolver } from "@hookform/resolvers/zod"
import { ChevronRight, GripVertical, MoreHorizontal, Plus, RotateCcw, Search } from "lucide-react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { useCurrentUser } from "@/components/dashboard-layout"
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
import { cn } from "@/lib/utils"

interface CategoryRow {
  id: string
  /** 条目编号（目录章节式：10 / 20，子条目 10-1 / 10-2） */
  code: string | null
  name: string
  parent_id: string | null
  category_type: string
  sort_order: number
  status: string
  remark: string | null
}

/** 拖拽数据：组头（顶层条目）或子条目行 */
interface DragRowData {
  type: "group" | "child"
  row: CategoryRow
}

/** 拖拽落点提交的最小变更 */
interface ReorderChange {
  id: string
  parent_id: string | null
  sort_order: number
}

/** 树形分组（父 + 子） */
interface CategoryGroup {
  parent: CategoryRow
  children: CategoryRow[]
}

/** 拖拽中的落点反馈 */
type DropPosition = "above" | "below" | "inside"

const CATEGORY_TYPE_LABELS: Record<string, string> = {
  EXPENSE: "支出",
  INCOME: "收入",
}

/** 排序比较：sort_order → id */
const cmpRow = (a: CategoryRow, b: CategoryRow) =>
  a.sort_order - b.sort_order || Number(a.id) - Number(b.id)

/** 拖拽行与目标行的几何关系：中点在目标上半 → above，下半 → below */
function getDropPosition(
  active: DragEndEvent["active"],
  over: DragEndEvent["over"]
): "above" | "below" {
  const a = active.rect.current.translated
  const o = over?.rect
  if (!a || !o) return "below"
  return a.top + a.height / 2 > o.top + o.height / 2 ? "below" : "above"
}

export function CategoryManager() {
  const user = useCurrentUser()
  const canWrite = can(user.role, "base-data", "write")

  const [list, setList] = useState<CategoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [reordering, setReordering] = useState(false)

  // 当前 tab（支出 / 收入两个独立页签）
  const [typeFilter, setTypeFilter] = useState<"EXPENSE" | "INCOME">("EXPENSE")
  const [search, setSearch] = useState("")

  // 折叠的组（组头 id）
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  // 拖拽反馈（activeId / 落点高亮）
  const [activeDrag, setActiveDrag] = useState<DragRowData | null>(null)
  const [dropTarget, setDropTarget] = useState<{ overId: string; position: DropPosition } | null>(
    null
  )

  // 弹窗
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CategoryRow | null>(null)
  /** 新增子条目时的父条目预填 */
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
      setList(
        json.data.map((c) => ({
          ...c,
          id: String(c.id),
          parent_id: c.parent_id != null ? String(c.parent_id) : null,
        }))
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询条目失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 初始加载同步置 loading 再拉数，属预期级联渲染
    void fetchCategories()
  }, [fetchCategories])

  /** 收集某条目的全部后代 ID（防环：编辑时排除可选父） */
  const collectDescendants = useCallback(
    (rootId: string): Set<string> => {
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
    },
    [list]
  )

  /** 当前 tab 的分组树；搜索时只留命中路径 */
  const groups = useMemo<CategoryGroup[]>(() => {
    const knownIds = new Set(list.map((c) => c.id))
    const byParent = new Map<string, CategoryRow[]>()
    const tops: CategoryRow[] = []
    for (const c of list) {
      if (c.parent_id == null || !knownIds.has(c.parent_id)) {
        // 顶层；孤儿（父被删但 parent_id 残留）兜底当顶层展示
        tops.push(c.parent_id == null ? c : { ...c, parent_id: null })
      } else {
        const arr = byParent.get(c.parent_id) ?? []
        arr.push(c)
        byParent.set(c.parent_id, arr)
      }
    }
    tops.sort(cmpRow)
    for (const arr of byParent.values()) arr.sort(cmpRow)

    const keyword = search.trim()
    const result: CategoryGroup[] = []
    for (const parent of tops) {
      if (parent.category_type !== typeFilter) continue
      const children = byParent.get(parent.id) ?? []
      if (keyword) {
        const parentHit = parent.name.includes(keyword) || parent.code?.includes(keyword)
        const hitChildren = children.filter(
          (c) => c.name.includes(keyword) || c.code?.includes(keyword)
        )
        if (!parentHit && hitChildren.length === 0) continue
        result.push({ parent, children: parentHit ? children : hitChildren })
      } else {
        result.push({ parent, children })
      }
    }
    return result
  }, [list, search, typeFilter])

  /** 各 tab 的组数（页签角标） */
  const groupCounts = useMemo(() => {
    const counts = { EXPENSE: 0, INCOME: 0 }
    for (const c of list) {
      if (c.parent_id == null) {
        if (c.category_type === "EXPENSE") counts.EXPENSE += 1
        else if (c.category_type === "INCOME") counts.INCOME += 1
      }
    }
    return counts
  }, [list])

  /** 搜索过滤时树不完整，拖拽无意义 */
  const dragDisabled = !canWrite || reordering || !!search.trim()

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // ── 拖拽落点计算 ──────────────────────────────

  /** 子行插入目标行前/后（同组或跨组） */
  const insertChildAround = (
    child: CategoryRow,
    targetId: string,
    position: "above" | "below"
  ): ReorderChange[] => {
    const target = list.find((r) => r.id === targetId)
    if (!target || target.parent_id == null) return []
    const siblings = list
      .filter((r) => r.parent_id === target.parent_id && r.id !== child.id)
      .sort(cmpRow)
    const targetIndex = siblings.findIndex((r) => r.id === targetId)
    if (targetIndex < 0) return []
    const insertIndex = position === "below" ? targetIndex + 1 : targetIndex
    const next = [...siblings.slice(0, insertIndex), child, ...siblings.slice(insertIndex)]
    return next.map((r, i) => ({
      id: r.id,
      parent_id: target.parent_id,
      sort_order: (i + 1) * 10,
    }))
  }

  /** 子行挂到组末尾（改归属 / 移到组尾） */
  const moveChildToGroupEnd = (child: CategoryRow, groupId: string): ReorderChange[] => {
    const group = list.find((r) => r.id === groupId)
    if (!group || group.parent_id != null) return [] // 只能挂顶层组下（两层树）
    const siblings = list.filter((r) => r.parent_id === groupId && r.id !== child.id).sort(cmpRow)
    return [...siblings, child].map((r, i) => ({
      id: r.id,
      parent_id: groupId,
      sort_order: (i + 1) * 10,
    }))
  }

  /** 顶层组重排 */
  const reorderGroups = (
    dragged: CategoryRow,
    targetGroupId: string,
    position: "above" | "below"
  ): ReorderChange[] => {
    const tops = list.filter((r) => r.parent_id == null).sort(cmpRow)
    const rest = tops.filter((r) => r.id !== dragged.id)
    const targetIndex = rest.findIndex((r) => r.id === targetGroupId)
    if (targetIndex < 0) return []
    const insertIndex = position === "below" ? targetIndex + 1 : targetIndex
    const next = [...rest.slice(0, insertIndex), dragged, ...rest.slice(insertIndex)]
    return next.map((r, i) => ({ id: r.id, parent_id: null, sort_order: (i + 1) * 10 }))
  }

  /** 乐观更新 + 提交，失败回滚 */
  const saveReorder = useCallback(
    async (changes: ReorderChange[], rollback: CategoryRow[]) => {
      setReordering(true)
      setList((prev) => {
        const byChange = new Map(changes.map((c) => [c.id, c]))
        return prev.map((c) => {
          const change = byChange.get(c.id)
          return change
            ? { ...c, parent_id: change.parent_id, sort_order: change.sort_order }
            : c
        })
      })
      try {
        const res = await fetch("/api/categories/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: changes.map((c) => ({
              id: Number(c.id),
              parent_id: c.parent_id != null ? Number(c.parent_id) : null,
              sort_order: c.sort_order,
            })),
          }),
        })
        const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
        if (!res.ok) throw new Error(json.error ?? "保存失败")
        toast.success(json.message ?? "条目顺序已保存")
      } catch (error) {
        setList(rollback)
        toast.error(error instanceof Error ? error.message : "保存条目顺序失败")
      } finally {
        setReordering(false)
      }
    },
    []
  )

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveDrag((event.active.data.current as DragRowData | undefined) ?? null)
    setDropTarget(null)
  }, [])

  const handleDragOver = useCallback((event: DragOverEvent) => {
    const { active, over } = event
    if (!over) {
      setDropTarget(null)
      return
    }
    const overId = String(over.id)
    const activeType = (active.data.current as DragRowData | undefined)?.type
    // 子行拖到组头 = 挂入该组；组头拖到组头 = 顶层排序插入
    if (overId.startsWith("group-") && activeType === "child") {
      setDropTarget({ overId, position: "inside" })
    } else {
      const a = active.rect.current.translated
      const o = over.rect
      const position: DropPosition =
        a && o && a.top + a.height / 2 > o.top + o.height / 2 ? "below" : "above"
      setDropTarget({ overId, position })
    }
  }, [])

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event
      const activeData = active.data.current as DragRowData | undefined
      setActiveDrag(null)
      setDropTarget(null)
      if (!over || !activeData || active.id === over.id) return
      if (dragDisabled) return

      const overId = String(over.id)
      let changes: ReorderChange[] = []
      if (activeData.type === "child") {
        const child = activeData.row
        if (overId.startsWith("group-")) {
          changes = moveChildToGroupEnd(child, overId.slice("group-".length))
        } else if (overId.startsWith("child-")) {
          changes = insertChildAround(child, overId.slice("child-".length), getDropPosition(active, over))
        }
      } else if (activeData.type === "group" && overId.startsWith("group-")) {
        changes = reorderGroups(activeData.row, overId.slice("group-".length), getDropPosition(active, over))
      }
      if (changes.length === 0) return
      void saveReorder(changes, list)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 落点计算依赖当前 list 快照，回调语义稳定
    [dragDisabled, list, saveReorder]
  )

  const handleDragCancel = useCallback(() => {
    setActiveDrag(null)
    setDropTarget(null)
  }, [])

  const handleReset = useCallback(() => {
    setSearch("")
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
      toast.success(json.message ?? "条目已删除")
      setDeleting(null)
      void fetchCategories()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除条目失败")
    } finally {
      setDeleteLoading(false)
    }
  }, [deleting, fetchCategories])

  const toggleCollapse = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  /** 打开新增子条目弹窗（父预填） */
  const openAddChild = useCallback((parent: CategoryRow) => {
    setEditing(null)
    setPresetParent(parent)
    setFormOpen(true)
  }, [])

  /** 打开编辑弹窗 */
  const openEdit = useCallback((row: CategoryRow) => {
    setPresetParent(null)
    setEditing(row)
    setFormOpen(true)
  }, [])

  /** 打开新增顶层条目弹窗（类型默认为当前 tab） */
  const openAddTop = useCallback(() => {
    setEditing(null)
    setPresetParent(null)
    setFormOpen(true)
  }, [])

  const activeLabel = CATEGORY_TYPE_LABELS[typeFilter]
  const activeOverlayRow = activeDrag?.row

  return (
    <div className="space-y-4">
      {/* 工具条 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索编号 / 条目名称"
            className="h-9 w-56 pl-8"
          />
        </div>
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
          <Button size="sm" className="ml-auto h-9" onClick={openAddTop}>
            <Plus className="mr-1 size-4" />
            新增条目
          </Button>
        )}
      </div>

      {/* 条目目录树 */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="overflow-hidden rounded-sm border bg-card paper-shadow">
          {/* 支出 / 收入 两个页签 */}
          <div className="flex items-end gap-1 border-b border-border px-3">
            {(["EXPENSE", "INCOME"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={cn(
                  "relative -mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2 font-serif text-sm outline-none transition-colors duration-(--motion-fast)",
                  typeFilter === t
                    ? "border-cinnabar font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {CATEGORY_TYPE_LABELS[t]}条目
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70">
                  {groupCounts[t]}
                </span>
              </button>
            ))}
            <span className="ml-2 pb-2 font-mono text-[10px] tabular-nums text-muted-foreground/60">
              目录章节式编号
            </span>
          </div>

          {loading ? (
            <div className="space-y-1.5 p-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-8 animate-pulse rounded bg-muted/60" />
              ))}
            </div>
          ) : groups.length === 0 ? (
            <div className="flex h-32 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <p>{search.trim() ? "没有匹配的条目" : `暂无${activeLabel}条目`}</p>
              {canWrite && !search.trim() && (
                <Button size="sm" variant="outline" className="h-8" onClick={openAddTop}>
                  <Plus className="mr-1 size-3.5" />
                  建立第一个条目
                </Button>
              )}
            </div>
          ) : (
            <SortableContext
              items={groups.map((g) => `group-${g.parent.id}`)}
              strategy={verticalListSortingStrategy}
            >
              <div className="stagger">
                {groups.map((group) => (
                  <CategoryGroupNode
                    key={group.parent.id}
                    group={group}
                    collapsed={collapsed.has(group.parent.id)}
                    dragDisabled={dragDisabled}
                    dropTarget={
                      dropTarget?.overId === `group-${group.parent.id}`
                        ? dropTarget.position
                        : null
                    }
                    childDropTarget={dropTarget}
                    onToggleCollapse={() => toggleCollapse(group.parent.id)}
                    onAddChild={openAddChild}
                    onEdit={openEdit}
                    onDelete={setDeleting}
                  />
                ))}
              </div>
            </SortableContext>
          )}

          {/* 拖拽教学提示 */}
          {canWrite && !loading && !search.trim() && (
            <p className="border-t bg-secondary/20 px-3 py-1.5 text-xs text-muted-foreground">
              拖住 <GripVertical className="inline size-3.5" /> 把手可调整顺序；拖到组名上松手即改归属。
            </p>
          )}
        </div>

        {/* 浮起的拖拽影子 */}
        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
          {activeOverlayRow ? (
            activeDrag?.type === "child" ? (
              <ChildRowShell row={activeOverlayRow} overlay />
            ) : (
              <GroupHeaderShell row={activeOverlayRow} childCount={0} overlay />
            )
          ) : null}
        </DragOverlay>
      </DndContext>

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
        defaultType={typeFilter}
        allCategories={list}
        collectDescendants={collectDescendants}
        onSuccess={() => void fetchCategories()}
      />

      {/* 删除确认 */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除条目</DialogTitle>
            <DialogDescription>
              确定删除「{deleting?.name}」吗？有子条目或已被账单/支出引用的条目无法删除。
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

/** 条目组：组头（可拖排序、可挂入子行）+ 子行列表（组内排序，树形连接线） */
function CategoryGroupNode({
  group,
  collapsed,
  dragDisabled,
  dropTarget,
  childDropTarget,
  onToggleCollapse,
  onAddChild,
  onEdit,
  onDelete,
}: {
  group: CategoryGroup
  collapsed: boolean
  dragDisabled: boolean
  /** 本组头上的落点反馈（inside = 挂入；above/below = 顶层插入线） */
  dropTarget: DropPosition | null
  childDropTarget: { overId: string; position: DropPosition } | null
  onToggleCollapse: () => void
  onAddChild: (parent: CategoryRow) => void
  onEdit: (row: CategoryRow) => void
  onDelete: (row: CategoryRow) => void
}) {
  const { parent, children } = group
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `group-${parent.id}`,
    data: { type: "group", row: parent },
    disabled: dragDisabled,
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div ref={setNodeRef} style={style} className={cn(isDragging && "opacity-40")}>
      {/* 组头 */}
      <GroupHeaderShell
        row={parent}
        childCount={children.length}
        attributes={attributes}
        listeners={listeners}
        collapsed={collapsed}
        onToggleCollapse={onToggleCollapse}
        dragDisabled={dragDisabled}
        dropTarget={dropTarget}
        onAddChild={onAddChild}
        onEdit={onEdit}
        onDelete={onDelete}
      />

      {/* 子行区：树形连接线（竖轨 + 每行肘形拐角） */}
      {!collapsed && children.length > 0 && (
        <div className="relative border-b border-border/60 bg-secondary/10">
          {dropTarget === "inside" && (
            <div className="absolute inset-x-0 bottom-0 z-10 h-0.5 bg-cinnabar" aria-hidden />
          )}
          <SortableContext
            items={children.map((c) => `child-${c.id}`)}
            strategy={verticalListSortingStrategy}
          >
            {children.map((child, index) => (
              <SortableChildRow
                key={child.id}
                row={child}
                isLast={index === children.length - 1}
                dragDisabled={dragDisabled}
                dropPosition={
                  childDropTarget?.overId === `child-${child.id}`
                    ? childDropTarget.position
                    : null
                }
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </SortableContext>
        </div>
      )}
    </div>
  )
}

/** 组头外壳（本体 + DragOverlay 共用渲染） */
function GroupHeaderShell({
  row,
  childCount,
  attributes,
  listeners,
  collapsed,
  onToggleCollapse,
  dragDisabled,
  dropTarget,
  onAddChild,
  onEdit,
  onDelete,
  overlay = false,
}: {
  row: CategoryRow
  childCount: number
  attributes?: DraggableAttributes
  listeners?: DraggableSyntheticListeners
  collapsed?: boolean
  onToggleCollapse?: () => void
  dragDisabled?: boolean
  /** inside = 子行挂入高亮；above/below = 顶层插入线 */
  dropTarget?: DropPosition | null
  onAddChild?: (parent: CategoryRow) => void
  onEdit?: (row: CategoryRow) => void
  onDelete?: (row: CategoryRow) => void
  overlay?: boolean
}) {
  return (
    <div
      className={cn(
        "relative flex items-center gap-2 border-b border-border/60 bg-card px-3 py-2",
        dropTarget === "inside" && "bg-primary/5 ring-1 ring-inset ring-primary/50",
        overlay && "rotate-1 scale-[1.02] border-primary/40 bg-card paper-shadow"
      )}
    >
      {/* 顶层插入线 */}
      {dropTarget === "above" && (
        <div className="absolute inset-x-2 -top-px z-10 h-0.5 bg-cinnabar" aria-hidden />
      )}
      {dropTarget === "below" && (
        <div className="absolute inset-x-2 -bottom-px z-10 h-0.5 bg-cinnabar" aria-hidden />
      )}

      {/* 折叠 */}
      {onToggleCollapse && (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "展开子条目" : "折叠子条目"}
          className="rounded-sm p-0.5 text-muted-foreground outline-none hover:bg-accent/50"
        >
          <ChevronRight
            className={cn("size-3.5 transition-transform", !collapsed && "rotate-90")}
          />
        </button>
      )}

      {/* 拖拽把手（键盘可拖：空格拾起，方向键移动，回车落下） */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        disabled={dragDisabled}
        aria-label={`拖拽调整「${row.name}」顺序`}
        className={cn(
          "cursor-grab touch-none rounded-sm p-0.5 outline-none",
          dragDisabled
            ? "cursor-not-allowed text-muted-foreground/20"
            : "text-muted-foreground/40 hover:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring active:cursor-grabbing"
        )}
      >
        <GripVertical className="size-4" />
      </button>

      <CodeBadge code={row.code} />
      <span className="font-serif text-sm font-semibold tracking-wide">{row.name}</span>
      <span className="rounded-[2px] border border-border/60 bg-secondary/40 px-1.5 py-px font-mono text-[10px] tabular-nums text-muted-foreground">
        {childCount} 子条目
      </span>
      {row.status !== "active" && <StatusSeal active={false} />}

      {/* 操作 */}
      <span className="ml-auto flex items-center gap-0.5">
        {onAddChild && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-[11px] text-muted-foreground"
            onClick={() => onAddChild(row)}
            title="新增子条目"
          >
            <Plus className="size-3.5" />
          </Button>
        )}
        {(onEdit || onDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-7" aria-label="条目操作">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onEdit && <DropdownMenuItem onClick={() => onEdit(row)}>编辑</DropdownMenuItem>}
              {onDelete && (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDelete(row)}
                >
                  删除
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </span>
    </div>
  )
}

/** 子条目行（可拖排序；拖到组头 = 改归属） */
function SortableChildRow({
  row,
  isLast,
  dragDisabled,
  dropPosition,
  onEdit,
  onDelete,
}: {
  row: CategoryRow
  isLast: boolean
  dragDisabled: boolean
  dropPosition: DropPosition | null
  onEdit: (row: CategoryRow) => void
  onDelete: (row: CategoryRow) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `child-${row.id}`,
    data: { type: "child", row },
    disabled: dragDisabled,
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div ref={setNodeRef} style={style} className={cn(isDragging && "opacity-40")}>
      <ChildRowShell
        row={row}
        isLast={isLast}
        attributes={attributes}
        listeners={listeners}
        dragDisabled={dragDisabled}
        dropPosition={dropPosition}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </div>
  )
}

/** 子行外壳（本体 + DragOverlay 共用渲染）：把手 → 肘形连接线 → 编号 → 名称 */
function ChildRowShell({
  row,
  isLast = true,
  attributes,
  listeners,
  dragDisabled,
  dropPosition,
  onEdit,
  onDelete,
  overlay = false,
}: {
  row: CategoryRow
  isLast?: boolean
  attributes?: DraggableAttributes
  listeners?: DraggableSyntheticListeners
  dragDisabled?: boolean
  dropPosition?: DropPosition | null
  onEdit?: (row: CategoryRow) => void
  onDelete?: (row: CategoryRow) => void
  overlay?: boolean
}) {
  return (
    <div
      className={cn(
        "group relative flex items-center gap-2 px-3 py-1.5 hover:bg-accent/20",
        overlay && "rotate-1 scale-[1.02] border-primary/40 bg-card paper-shadow"
      )}
    >
      {/* 排序插入线（朱砂，账本划线习惯） */}
      {dropPosition === "above" && (
        <div className="absolute inset-x-2 -top-px z-10 h-0.5 bg-cinnabar" aria-hidden />
      )}
      {dropPosition === "below" && (
        <div className="absolute inset-x-2 -bottom-px z-10 h-0.5 bg-cinnabar" aria-hidden />
      )}

      {/* 拖拽把手 */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        disabled={dragDisabled}
        aria-label={`拖拽调整「${row.name}」`}
        className={cn(
          "w-4 shrink-0 cursor-grab touch-none rounded-sm p-0.5 outline-none",
          dragDisabled
            ? "cursor-not-allowed text-muted-foreground/20"
            : "text-muted-foreground/40 hover:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring active:cursor-grabbing"
        )}
      >
        <GripVertical className="size-4" />
      </button>

      {/* 树形肘形连接线：非末行 ├，末行 └ */}
      <span className="relative w-4 shrink-0 self-stretch" aria-hidden>
        <span
          className={cn(
            "absolute left-1/2 w-px bg-border/80",
            isLast ? "top-0 h-1/2" : "top-0 h-full"
          )}
        />
        <span className="absolute left-1/2 top-1/2 h-px w-1/2 bg-border/80" />
      </span>

      <CodeBadge code={row.code} />
      <span className="text-sm">{row.name}</span>
      {row.status !== "active" && <StatusSeal active={false} />}
      {row.remark && (
        <span
          className="ml-1 hidden max-w-48 truncate text-xs text-muted-foreground/70 md:block"
          title={row.remark}
        >
          {row.remark}
        </span>
      )}

      {(onEdit || onDelete) && (
        <span className="ml-auto flex items-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-7" aria-label="子条目操作">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onEdit && <DropdownMenuItem onClick={() => onEdit(row)}>编辑</DropdownMenuItem>}
              {onDelete && (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDelete(row)}
                >
                  删除
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      )}
    </div>
  )
}

/** 条目编号徽章（目录章节式，等宽对齐） */
function CodeBadge({ code }: { code: string | null }) {
  return (
    <span className="inline-flex min-w-9 shrink-0 items-center justify-center rounded-[2px] border border-border/70 bg-secondary/50 px-1.5 py-px font-mono text-[10px] tabular-nums text-muted-foreground">
      {code ?? "—"}
    </span>
  )
}

/** 停用小章（虚线，与收款状态章呼应） */
function StatusSeal({ active }: { active: boolean }) {
  if (active) return null
  return (
    <span className="inline-flex items-center rounded-[2px] border border-dashed border-muted-foreground/50 px-1.5 py-px font-serif text-[10px] tracking-[0.2em] text-muted-foreground">
      停用
    </span>
  )
}

/** 新增 / 编辑条目弹窗（支持改父调整归属、编号自动推荐） */
function CategoryFormDialog({
  open,
  onOpenChange,
  category,
  presetParent,
  defaultType,
  allCategories,
  collectDescendants,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  category: CategoryRow | null
  /** 「新增子条目」入口的父条目预填 */
  presetParent: CategoryRow | null
  /** 「新增条目」入口的类型预填（当前 tab） */
  defaultType: "EXPENSE" | "INCOME"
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
      code: "",
      name: "",
      category_type: undefined as unknown as CategoryCreateInput["category_type"],
      parent_id: null,
      sort_order: 10,
      status: "active",
      remark: "",
    },
  })

  /** 编号自动推荐：子条目 = 父编号-n；顶层 = 当前类型最大顶层编号 + 10 */
  const suggestCode = useCallback(
    (type: string): string => {
      if (presetParent) {
        const siblings = allCategories.filter((c) => c.parent_id === presetParent.id)
        return `${presetParent.code ?? "?"}-${siblings.length + 1}`
      }
      const tops = allCategories.filter(
        (c) => c.parent_id == null && c.category_type === type
      )
      const nums = tops
        .map((t) => Number((t.code ?? "0").split("-")[0]))
        .filter((n) => Number.isFinite(n))
      const max = nums.length > 0 ? Math.max(...nums) : 0
      return String(max + 10)
    },
    [allCategories, presetParent]
  )

  useEffect(() => {
    if (!open) return
    if (category) {
      reset({
        code: category.code ?? "",
        name: category.name,
        category_type: category.category_type as CategoryCreateInput["category_type"],
        parent_id: category.parent_id != null ? Number(category.parent_id) : null,
        sort_order: category.sort_order,
        status: category.status as CategoryCreateInput["status"],
        remark: category.remark ?? "",
      })
    } else {
      reset({
        code: suggestCode(presetParent ? presetParent.category_type : defaultType),
        name: "",
        category_type: presetParent
          ? (presetParent.category_type as CategoryCreateInput["category_type"])
          : defaultType,
        parent_id: presetParent ? Number(presetParent.id) : null,
        sort_order: 10,
        status: "active",
        remark: "",
      })
    }
  }, [open, category, presetParent, defaultType, reset, suggestCode])

  const currentType = watch("category_type")

  /** 可选父条目：同类型、非自身、非自身后代（防环） */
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
          code: values.code?.trim() || null,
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
      toast.success(category ? "条目已更新" : "条目已创建")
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
          <DialogTitle>{category ? "编辑条目" : presetParent ? "新增子条目" : "新增条目"}</DialogTitle>
          <DialogDescription>
            {presetParent ? `父条目：${presetParent.name}` : "顶层条目不选父条目"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="code">条目编号</Label>
              <Input id="code" placeholder="如 10-1（留空自动推荐）" {...register("code")} />
              {errors.code && <p className="text-xs text-destructive">{errors.code.message}</p>}
            </div>

            <div className="space-y-2">
              <Label>条目类型 *</Label>
              <Controller
                control={control}
                name="category_type"
                render={({ field }) => (
                  <Select
                    value={field.value ?? ""}
                    onValueChange={(v) => {
                      field.onChange(v)
                      // 类型切换后清空父条目（父子类型必须一致），新条目重新推荐编号
                      setValue("parent_id", null)
                      if (!category) setValue("code", suggestCode(v))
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
              <Label htmlFor="name">条目名称 *</Label>
              <Input id="name" placeholder="如：油费" {...register("name")} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label>父条目（可调整归属）</Label>
              <Controller
                control={control}
                name="parent_id"
                render={({ field }) => (
                  <SelectWithClear
                    value={field.value != null ? field.value : null}
                    onValueChange={(v) => field.onChange(v ? Number(v) : null)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="不选则为顶层条目" />
                    </SelectTrigger>
                    <SelectContent>
                      {parentOptions.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.code ? `${c.code} · ` : ""}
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
