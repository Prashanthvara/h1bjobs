"use client"

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Container } from "@/components/Container";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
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
            <h3 className="text-lg font-semibold lg:pb-2.5 lg:text-base">
                <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen(!open)}
                    className="flex h-14 w-full items-center justify-between border-t border-ink lg:hidden"
                >
                    {title}
                    <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
                </button>
                <span className="hidden lg:block">{title}</span>
            </h3>
            <ul className={cn("lg:block", !open && "hidden")}>
                {pages.map(({ kind, name, path, count }) => (
                    <li key={path} className="border-t">
                        <Link href={`/jobs/${path}`} prefetch={false} className="group flex min-h-12 items-center gap-2.5 py-2.5 lg:min-h-11">
                            {kind === "field" && (
                                <span aria-hidden className="size-4 shrink-0 rounded-full" style={{ backgroundColor: departmentStyle(name).backgroundColor }} />
                            )}
                            <span className="flex-1 text-base group-hover:underline">{name}</span>
                            <span className="text-sm tabular-nums text-ink-muted">{count}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function BrowseJobs({ title, pages }: { title: string; pages: LandingPage[] }) {
    return (
        <section className="w-full border-t">
            <Container className="py-10 xl:py-18">
                <h2 className="text-2xl font-bold tracking-tight xl:text-4xl"><UnbrokenTerms>{title}</UnbrokenTerms></h2>
                <div className="mt-5 grid gap-x-12 lg:mt-8 lg:grid-cols-3">
                    {COLUMNS.map(({ kind, title: columnTitle }) => (
                        <Column key={kind} title={columnTitle} pages={pages.filter((page) => page.kind === kind)} startOpen={kind === "field"} />
                    ))}
                </div>
            </Container>
        </section>
    );
}
