import { Button } from "@/components/ui/button"

/** First, last, and the current page with its neighbors; null marks a gap. */
export function getPageLinks(current: number, total: number): Array<number | null> {
    const pages = [...new Set([1, current - 1, current, current + 1, total])].filter((page) => page >= 1 && page <= total)
    return pages.flatMap((page, index) => (index > 0 && page - pages[index - 1] > 1 ? [null, page] : [page]))
}

interface PagerProps {
    page: number
    pageCount: number
    onChange: (page: number) => void
}

export function Pager({ page, pageCount, onChange }: PagerProps) {
    if (pageCount <= 1) return null

    return (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2">
            <ol className="flex items-center gap-1">
                {getPageLinks(page, pageCount).map((link, index) => (
                    <li key={link ?? `gap-${index}`}>
                        {link === null ? (
                            <span aria-hidden className="flex w-5 justify-center text-ink-muted">…</span>
                        ) : (
                            <Button
                                type="button"
                                variant={link === page ? "primary" : "text"}
                                size="icon"
                                // Narrower than tall on phones, so the numbers stay on one row.
                                className="w-9 tabular-nums sm:w-11"
                                aria-label={`Page ${link}`}
                                aria-current={link === page ? "page" : undefined}
                                onClick={() => onChange(link)}
                            >
                                {link}
                            </Button>
                        )}
                    </li>
                ))}
            </ol>
            <div className="flex gap-2">
                <Button type="button" variant="outline" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}>
                    Previous
                </Button>
                <Button type="button" variant="outline" aria-label="Next page" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
                    Next
                </Button>
            </div>
        </nav>
    )
}
