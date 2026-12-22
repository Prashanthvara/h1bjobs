import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// The names added in globals.css. Without them, "rounded-md rounded-control" would keep both.
const twMerge = extendTailwindMerge({
  extend: { theme: { color: ["ink", "ink-muted", "success"], radius: ["control", "card"] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
