import type { ComponentProps, ReactNode } from "react";
import { safeHref } from "@/lib/safeHref";

export function ExternalLink({ href, fallback = null, ...props }: ComponentProps<"a"> & { fallback?: ReactNode }) {
    const safe = safeHref(href);
    return safe ? <a {...props} href={safe} target="_blank" rel="noopener noreferrer" /> : fallback;
}
