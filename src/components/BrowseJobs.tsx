"use client"

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { departmentStyle } from "@/lib/departmentColors";
import type { LandingKind, LandingPage } from "@/lib/landingPages";
import { cn } from "@/lib/utils";

const COLUMNS: Array<{ kind: LandingKind; title: string }> = [
    { kind: "field", title: "By field" },
    { kind: "state", title: "By state" },
    { kind: "employer", title: "By employer" },
];

/** Closed columns stay in the HTML, so search engines still find every page. Desktop always shows all three. */
function Column({ title, pages, startOpen }: { title: string; pages: LandingPage[]; startOpen: boolean }) {
    const [open, setOpen] = useState(startOpen);
    return (
        <div>
            <h3 className="text-[17px] font-semibold text-[#0A0A0A] lg:pb-2.5 lg:text-base">
                <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen(!open)}
                    className="flex h-14 w-full items-center justify-between border-t border-[#0A0A0A] lg:hidden"
                >
                    {title}
                    <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
                </button>
                <span className="hidden lg:block">{title}</span>
            </h3>
            <ul className={cn("lg:block", !open && "hidden")}>
                {pages.map(({ kind, name, path, count }) => (
                    <li key={path} className="border-t border-[#E8E8E8]">
                        <Link href={`/jobs/${path}`} prefetch={false} className="group flex min-h-12 items-center gap-2.5 py-2.5 lg:min-h-11">
                            {kind === "field" && (
                                <span aria-hidden className="size-4 shrink-0 rounded" style={{ backgroundColor: departmentStyle(name).backgroundColor }} />
                            )}
                            <span className="flex-1 text-base leading-[22px] text-[#0A0A0A] group-hover:underline">{name}</span>
                            <span className="text-[15px] tabular-nums text-gray-600">{count}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function BrowseJobs({ title, pages }: { title: string; pages: LandingPage[] }) {
    return (
        <section className="w-full border-t border-[#E8E8E8]">
            <div className="mx-auto max-w-7xl px-7 pb-12 pt-10 md:px-10 lg:px-[150px] xl:pb-[88px] xl:pt-[72px]">
                <h2 className="text-[28px] font-bold leading-8 tracking-[-0.025em] text-[#0A0A0A] xl:text-4xl xl:leading-10">{title}</h2>
                <div className="mt-5 grid gap-x-12 lg:mt-8 lg:grid-cols-3">
                    {COLUMNS.map(({ kind, title: columnTitle }) => (
                        <Column key={kind} title={columnTitle} pages={pages.filter((page) => page.kind === kind)} startOpen={kind === "field"} />
                    ))}
                </div>
            </div>
        </section>
    );
}
