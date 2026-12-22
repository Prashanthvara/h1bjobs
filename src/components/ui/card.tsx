import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

export function Card({ className, ...props }: ComponentProps<"div">) {
    return <div className={cn("rounded-card border bg-card text-card-foreground", className)} {...props} />
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
    return <div className={cn("p-6 pt-0", className)} {...props} />
}
