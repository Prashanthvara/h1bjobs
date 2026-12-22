import type { ComponentProps } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

/** Also for links that look like buttons: `<a className={cn(buttonVariants(), className)}>`. */
export const buttonVariants = cva(
    "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-control text-sm font-semibold ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
    {
        variants: {
            variant: {
                primary: "bg-ink text-white hover:bg-ink/90",
                outline: "border border-input bg-background text-ink hover:bg-accent",
                text: "text-ink hover:underline",
            },
            size: {
                default: "px-4 py-2",
                icon: "w-11",
            },
        },
        defaultVariants: { variant: "primary", size: "default" },
    }
)

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>

export function Button({ className, variant, size, ...props }: ButtonProps) {
    return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />
}
