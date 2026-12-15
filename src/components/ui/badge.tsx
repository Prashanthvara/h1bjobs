import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

const BASE = "inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 gap-1 overflow-hidden"
const VARIANTS = {
    secondary: "border-transparent bg-secondary text-secondary-foreground",
    outline: "text-foreground",
}

export function Badge({ className, variant, ...props }: ComponentProps<"span"> & { variant: keyof typeof VARIANTS }) {
    return <span className={cn(BASE, VARIANTS[variant], className)} {...props} />
}
