"use client"

import { useMemo, useState } from "react"
import { Check, ChevronsUpDown, X } from "lucide-react"
import { cn } from "@/lib/utils"
import type { FacetGroup, FacetOption } from "@/lib/facets"
import { getVisibleOptions } from "@/lib/comboboxOptions"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export interface ComboboxProps {
    placeholder: string
    /** Singular, e.g. "skill": used in the search and empty messages. */
    noun: string
    /** Pass either flat `options` or state/city `groups`. */
    options?: FacetOption[]
    groups?: FacetGroup[]
    selected: string[]
    onChange: (selected: string[]) => void
    /** Keeps the list open, shows counts, and makes a state row toggle all its cities. */
    multiple?: boolean
    className?: string
}

const valuesOf = (options: FacetOption[]) => options.map((option) => option.value)

export function Combobox({
    placeholder,
    noun,
    options,
    groups = [],
    selected,
    onChange,
    multiple = false,
    className,
}: ComboboxProps) {
    const [open, setOpen] = useState(false)
    const [search, setSearch] = useState("")

    const { visible, total } = useMemo(
        () => getVisibleOptions(options ?? [], search, selected[0]),
        [options, search, selected]
    )

    const allSelected = (values: string[]) => values.length > 0 && values.every((value) => selected.includes(value))

    const labels = multiple
        ? groups.flatMap(({ options: [state, ...cities] }) =>
            allSelected(valuesOf(cities)) ? [state] : cities.filter((city) => selected.includes(city.value))
        )
        : [...(options ?? []), ...groups.flatMap((group) => group.options)].filter((option) => option.value === selected[0])

    const toggle = (values: string[]) => {
        if (!multiple) {
            onChange(allSelected(values) ? [] : values)
            setOpen(false)
        } else if (allSelected(values)) {
            onChange(selected.filter((value) => !values.includes(value)))
        } else {
            onChange([...new Set([...selected, ...values])])
        }
    }

    const renderItem = (option: FacetOption, itemClass?: string, values = [option.value]) => (
        <CommandItem
            key={option.value}
            value={`${option.value}|${option.label}`}
            onSelect={() => toggle(values)}
            className={itemClass}
        >
            <Check className={cn("mr-2 h-4 w-4", allSelected(values) ? "opacity-100" : "opacity-0")} />
            {multiple ? <span className="flex-1 truncate">{option.label}</span> : option.label}
            {multiple && option.count !== undefined && (
                <span className="ml-2 shrink-0 tabular-nums opacity-60">{option.count.toLocaleString()}</span>
            )}
        </CommandItem>
    )

    return (
        <Popover
            open={open}
            onOpenChange={(nextOpen) => {
                // Reset on open, not on close, so the list doesn't repopulate while closing.
                if (nextOpen) setSearch("")
                setOpen(nextOpen)
            }}
        >
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className={cn(
                        "w-full h-11 justify-start text-left font-normal border-gray-200 shadow-sm",
                        selected.length === 0 && "text-gray-500",
                        className
                    )}
                >
                    <div className="flex min-w-0 flex-1 items-center justify-between">
                        <span className="truncate">
                            {labels.length > 1 ? `${labels[0].label}, +${labels.length - 1} more` : labels[0]?.label ?? placeholder}
                        </span>
                        <div className="ml-2 flex shrink-0 items-center gap-1">
                            {selected.length > 0 && (
                                <X
                                    className="h-4 w-4 shrink-0 opacity-50 cursor-pointer"
                                    onClick={(e) => {
                                        e.stopPropagation()
                                        onChange([])
                                    }}
                                />
                            )}
                            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                        </div>
                    </div>
                </Button>
            </PopoverTrigger>
            <PopoverContent
                className={cn("w-[--radix-popover-trigger-width] min-w-[200px] p-0", multiple && "max-w-[300px]")}
                align="start"
            >
                <Command
                    // getVisibleOptions already searched flat options; cmdk only sees mounted ones.
                    shouldFilter={!options}
                    filter={(value, query) => (value.split("|")[1] ?? "").toLowerCase().includes(query.toLowerCase()) ? 1 : 0}
                >
                    <CommandInput placeholder={`Search ${noun}s...`} value={search} onValueChange={setSearch} />
                    <CommandList>
                        <CommandEmpty>{`No ${noun} found.`}</CommandEmpty>
                        {options && <CommandGroup>{visible.map((option) => renderItem(option))}</CommandGroup>}
                        {groups.map(({ label, options: [state, ...cities] }) => (
                            <CommandGroup key={label}>
                                {renderItem(state, "text-xs font-medium text-muted-foreground", multiple ? valuesOf(cities) : undefined)}
                                {cities.map((city) => renderItem(city, "pl-4"))}
                            </CommandGroup>
                        ))}
                    </CommandList>
                    {total > visible.length && (
                        <p className="border-t px-3 py-2 text-xs text-gray-500">
                            Showing {visible.length} of {total.toLocaleString()}. Type to narrow.
                        </p>
                    )}
                </Command>
            </PopoverContent>
        </Popover>
    )
}
