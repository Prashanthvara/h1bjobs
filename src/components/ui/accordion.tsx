"use client"

import type { ComponentProps } from "react"
import * as AccordionPrimitive from "@radix-ui/react-accordion"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

export const Accordion = AccordionPrimitive.Root
export const AccordionItem = AccordionPrimitive.Item

/** Not a heading: it sits under the title of what it opens. */
export function AccordionTrigger({ className, children, ...props }: ComponentProps<typeof AccordionPrimitive.Trigger>) {
    return (
        <AccordionPrimitive.Trigger
            className={cn(buttonVariants({ variant: "outline" }), "gap-1 rounded-full [&[data-state=open]>svg]:rotate-180", className)}
            {...props}
        >
            {children}
            <ChevronDownIcon aria-hidden className="size-4 shrink-0 text-ink-muted transition-transform duration-200" />
        </AccordionPrimitive.Trigger>
    )
}

export function AccordionContent({ children, ...props }: ComponentProps<typeof AccordionPrimitive.Content>) {
    return (
        <AccordionPrimitive.Content
            className="overflow-hidden text-sm"
            {...props}
        >
            <div className="pt-0 pb-4">{children}</div>
        </AccordionPrimitive.Content>
    )
}
