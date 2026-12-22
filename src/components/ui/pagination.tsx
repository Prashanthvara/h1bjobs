import type { ComponentProps } from "react"
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button, type ButtonProps } from "@/components/ui/button"

export function Pagination(props: ComponentProps<"nav">) {
    return <nav role="navigation" aria-label="pagination" className="mx-auto flex w-full justify-center" {...props} />
}

export function PaginationContent(props: ComponentProps<"ul">) {
    return <ul className="flex flex-row flex-wrap items-center justify-center gap-0.5 sm:gap-1" {...props} />
}

export function PaginationLink({ isActive, ...props }: ButtonProps & { isActive?: boolean }) {
    return (
        <Button
            type="button"
            aria-current={isActive ? "page" : undefined}
            variant={isActive ? "outline" : "text"}
            size="icon"
            // Narrower than tall on phones, so the row of page numbers stays short.
            className="w-9 sm:w-11"
            {...props}
        />
    )
}

export function PaginationPrevious({ className, ...props }: ButtonProps) {
    return (
        <PaginationLink aria-label="Go to previous page" size="default" className={cn("gap-1 px-2.5 sm:pr-4", className)} {...props}>
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Previous</span>
        </PaginationLink>
    )
}

export function PaginationNext({ className, ...props }: ButtonProps) {
    return (
        <PaginationLink aria-label="Go to next page" size="default" className={cn("gap-1 px-2.5 sm:pl-4", className)} {...props}>
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-4 w-4" />
        </PaginationLink>
    )
}

export function PaginationEllipsis() {
    return (
        <span aria-hidden className="flex h-11 w-6 sm:w-9 items-center justify-center">
            <MoreHorizontal className="h-4 w-4" />
            <span className="sr-only">More pages</span>
        </span>
    )
}
