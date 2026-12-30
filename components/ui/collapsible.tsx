"use client"

import * as CollapsiblePrimitive from "@radix-ui/react-collapsible"
import { cn } from "@/lib/utils"

function Collapsible({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return (
    <CollapsiblePrimitive.Root 
      data-slot="collapsible" 
      {...props}
      // Radix UI 内部使用随机 ID，这会导致 hydration 错误
      // 我们通过确保只在客户端渲染（动态导入）来避免这个问题
      suppressHydrationWarning
    />
  )
}

function CollapsibleTrigger({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>) {
  return (
    <CollapsiblePrimitive.CollapsibleTrigger
      data-slot="collapsible-trigger"
      {...props}
      suppressHydrationWarning
    />
  )
}

function CollapsibleContent({
  forceMount = true,
  className,
  children,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>) {
  return (
    <CollapsiblePrimitive.CollapsibleContent
      data-slot="collapsible-content"
      forceMount={forceMount}
      {...props}
      suppressHydrationWarning
    >
      {/* 动画挂在内层包裹上：Radix 测量时会把行内 transitionDuration 置 0，
          直接挂在 Content 节点上的 grid 过渡会被杀死 */}
      <div className={cn("collapsible-drop", className)}>{children}</div>
    </CollapsiblePrimitive.CollapsibleContent>
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
