"use client"

import type { ComponentProps } from "react"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"

export function Tooltip(props: ComponentProps<typeof TooltipPrimitive.Root>) {
    return (
        <TooltipPrimitive.Provider delayDuration={0}>
            <TooltipPrimitive.Root {...props} />
        </TooltipPrimitive.Provider>
    )
}

export const TooltipTrigger = TooltipPrimitive.Trigger

export function TooltipContent({ children, ...props }: ComponentProps<typeof TooltipPrimitive.Content>) {
    return (
        <TooltipPrimitive.Portal>
            <TooltipPrimitive.Content
                className="bg-foreground text-background z-50 w-fit origin-(--radix-tooltip-content-transform-origin) rounded-md px-3 py-1.5 text-xs text-balance"
                {...props}
            >
                {children}
                <TooltipPrimitive.Arrow className="bg-foreground fill-foreground z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px]" />
            </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
    )
}
