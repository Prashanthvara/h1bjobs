import type { ComponentProps, ReactNode } from "react";
import { safeHref } from "@/lib/safeHref";

/** Every offsite link goes through here: URLs come from scraped data, so unsafe ones render `fallback`. */
export function ExternalLink({ href, fallback = null, ...props }: ComponentProps<"a"> & { fallback?: ReactNode }) {
    const safe = safeHref(href);
    return safe ? <a {...props} href={safe} target="_blank" rel="noopener noreferrer" /> : fallback;
}
