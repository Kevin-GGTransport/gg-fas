"use client"

import * as React from "react"
import * as CheckboxPrimitive from "@radix-ui/react-checkbox"
import { Check, Minus } from "lucide-react"

import { cn } from "@/lib/utils"

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, checked, ...props }, ref) => {
  // 检查是否为半选状态
  const isIndeterminate = checked === "indeterminate"
  
  return (
    <CheckboxPrimitive.Root
      ref={ref}
      className={cn(
        "peer relative h-5 w-5 shrink-0 rounded-[4px] border-2 border-input/70 bg-card ring-offset-background transition-colors duration-150 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-cinnabar data-[state=checked]:bg-cinnabar data-[state=indeterminate]:border-cinnabar data-[state=indeterminate]:bg-cinnabar hover:border-cinnabar/70",
        className
      )}
      checked={checked}
      {...props}
    >
      {/* 选中状态：显示对勾（只在 checked=true 时通过 Indicator 显示） */}
      {!isIndeterminate && (
        <CheckboxPrimitive.Indicator
          className={cn("flex items-center justify-center text-cinnabar-foreground animate-in fade-in-0 zoom-in-95 duration-150")}
        >
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </CheckboxPrimitive.Indicator>
      )}
      
      {/* 半选状态：显示短横线（只在 indeterminate 时显示） */}
      {isIndeterminate && (
        <div className="absolute inset-0 flex items-center justify-center text-cinnabar-foreground pointer-events-none">
          <Minus className="h-3.5 w-3.5 stroke-[3]" />
        </div>
      )}
    </CheckboxPrimitive.Root>
  )
})
Checkbox.displayName = CheckboxPrimitive.Root.displayName

export { Checkbox }

