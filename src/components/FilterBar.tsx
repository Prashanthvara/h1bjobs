"use client"

import { useEffect, useState, type ReactNode } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxProps } from "@/components/ui/combobox";

interface FilterBarProps {
    /** What is being filtered, e.g. "jobs". */
    subject: string;
    searchPlaceholder: string;
    searchQuery: string;
    /** Must be stable: the debounce restarts whenever it changes. */
    onSearchChange: (value: string) => void;
    /** Puts the desktop search box on its own line, for when the filters don't fit beside it. */
    stacked?: boolean;
    filters: Array<ComboboxProps & { width: string }>;
    /** Rendered after `filters`, once per layout. */
    extraFilter?: (width: string) => ReactNode;
    summary: ReactNode;
    action?: ReactNode;
    /** Omit when there is nothing to clear. */
    onClear?: () => void;
}

export function FilterBar({
    subject,
    searchPlaceholder,
    searchQuery,
    onSearchChange,
    stacked = false,
    filters,
    extraFilter,
    summary,
    action,
    onClear,
}: FilterBarProps) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const [query, setQuery] = useState(searchQuery);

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

    const searchBox = (placeholder: string, className: string) => (
        <div className={cn("relative", className)}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
                // 16px on phones: iOS zooms the page when a smaller field is focused.
                className="pl-9 pr-8 h-10 border-gray-200 text-base md:text-sm font-medium"
                placeholder={placeholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
                <X
                    className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 cursor-pointer hover:text-black"
                    onClick={() => setQuery("")}
                />
            )}
        </div>
    );

    // Stacked filters share one row evenly until there is room for their own widths.
    const shared = stacked ? "max-xl:w-0 max-xl:flex-1 max-xl:px-3" : "";

    const controls = (fullWidth: boolean) => (
        <>
            {filters.map(({ width, ...filter }) => (
                <Combobox
                    key={filter.noun}
                    className={cn("h-10 text-sm font-medium", fullWidth ? "w-full" : cn(width, shared))}
                    {...filter}
                />
            ))}
            {extraFilter?.(fullWidth ? "w-full" : shared)}
        </>
    );

    return (
        <div role="search" aria-label={`Filter ${subject}`} className="w-full">
            <div className="bg-white sticky top-[57px] z-40">
                <div className="max-w-7xl mx-auto px-7 md:px-10 lg:px-[150px] py-3">
                    <div className={cn("hidden md:flex items-center gap-2", stacked && "md:flex-wrap")}>
                        {searchBox(searchPlaceholder, stacked ? "w-full" : "flex-1 min-w-[200px]")}
                        {controls(false)}
                    </div>

                    <div className="md:hidden flex items-center gap-2">
                        {searchBox("Search...", "flex-1")}
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-10 px-3 shrink-0 font-medium relative"
                            onClick={() => setMobileOpen(!mobileOpen)}
                        >
                            <SlidersHorizontal className="h-4 w-4 mr-1.5" />
                            Filters
                        </Button>
                    </div>
                    {mobileOpen && <div className="md:hidden mt-3 space-y-3 pb-1">{controls(true)}</div>}
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-7 md:px-10 lg:px-[150px] py-3 flex flex-wrap items-center justify-end gap-2 text-sm">
                <div className="min-w-0 flex-1">{summary}</div>
                {action}
                {onClear && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onClear}
                        className="text-sm font-medium text-gray-500 hover:text-black h-auto py-1 px-2"
                    >
                        Clear
                        <X className="h-3.5 w-3.5 ml-1" />
                    </Button>
                )}
            </div>
        </div>
    );
}
