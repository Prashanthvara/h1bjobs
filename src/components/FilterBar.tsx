"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface FilterBarProps {
    /** What is being filtered, e.g. "jobs". */
    subject: string;
    /** Names the search box for screen readers. */
    searchLabel: string;
    searchPlaceholder: string;
    searchQuery: string;
    /** Must be stable: the debounce restarts whenever it changes. */
    onSearchChange: (value: string) => void;
    /** Dropdowns, side by side as fragment children. The bar sets their widths. */
    filters: ReactNode;
    summary: ReactNode;
    /** Quieter text beside `summary`. */
    detail?: ReactNode;
    action?: ReactNode;
    /** Omit when there is nothing to clear. */
    onClear?: () => void;
}

export function FilterBar({
    subject,
    searchLabel,
    searchPlaceholder,
    searchQuery,
    onSearchChange,
    filters,
    summary,
    detail,
    action,
    onClear,
}: FilterBarProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState(searchQuery);
    const filtersId = useId();
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const timer = setTimeout(() => onSearchChange(query), 300);
        return () => clearTimeout(timer);
    }, [query, onSearchChange]);

    // Follow the parent when it changes the query itself, e.g. "Clear".
    const [syncedQuery, setSyncedQuery] = useState(searchQuery);
    if (syncedQuery !== searchQuery) {
        setSyncedQuery(searchQuery);
        setQuery(searchQuery);
    }

    return (
        <div role="search" aria-label={`Filter ${subject}`}>
            <div className="flex flex-wrap gap-2">
                {/* Takes nearly all the spare width, until the filters no longer fit beside it and wrap. */}
                <div className="relative min-w-0 flex-1 md:grow-999 md:basis-44">
                    <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
                    <Input
                        ref={input}
                        aria-label={searchLabel}
                        className={cn("text-ellipsis pl-9", query && "pr-11")}
                        placeholder={searchPlaceholder}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    {query && (
                        <Button
                            type="button"
                            variant="text"
                            size="icon"
                            aria-label="Clear search"
                            className="absolute right-0 top-0"
                            onClick={() => {
                                setQuery("");
                                input.current?.focus();
                            }}
                        >
                            <X aria-hidden className="size-4" />
                        </Button>
                    )}
                </div>
                <Button
                    type="button"
                    variant="outline"
                    aria-expanded={open}
                    aria-controls={filtersId}
                    className="shrink-0 px-3 md:hidden"
                    onClick={() => setOpen(!open)}
                >
                    <SlidersHorizontal aria-hidden className="mr-1.5 size-4" />
                    Filters
                </Button>
                <div
                    id={filtersId}
                    className={cn(
                        "w-full min-w-0 flex-col gap-2 md:flex md:w-auto md:grow md:flex-row md:*:w-40 md:*:min-w-0 md:*:grow",
                        open ? "flex" : "hidden"
                    )}
                >
                    {filters}
                </div>
            </div>

            <div className="mt-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <div className="flex min-w-0 flex-1 basis-36 flex-col items-start gap-x-4 sm:flex-row sm:flex-wrap sm:items-center">
                    <div aria-live="polite" className="font-semibold text-ink">{summary}</div>
                    {detail && <div className="text-ink-muted">{detail}</div>}
                    {onClear && (
                        <Button
                            type="button"
                            variant="text"
                            className="px-0 underline underline-offset-4"
                            onClick={() => {
                                // Also drops text typed too recently to have reached the parent.
                                setQuery("");
                                onClear();
                            }}
                        >
                            Clear filters
                        </Button>
                    )}
                </div>
                {action}
            </div>
        </div>
    );
}
