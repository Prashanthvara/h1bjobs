"use client"

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { JobCard, SponsoredJobCard } from "@/components/JobCard";
import {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from "@/components/ui/pagination";
import type { CompanySummary } from "@/lib/companyTypes";
import type { Job } from "@/lib/jobTypes";
import { pickTwoSponsoredJobs } from "@/lib/sponsoredJobs";

const PAGE_SIZE = 25;

/** Exact name first, then the first company whose name contains, or is contained in, the job's. */
function findLogo(companies: CompanySummary[], org: string | null): string | null {
    if (!org) return null;
    const key = org.toLowerCase();
    const named = companies.filter((company) => company.logo_url).map((c) => ({ name: c.name.toLowerCase(), logo: c.logo_url }));
    const match = named.find(({ name }) => name === key) ?? named.find(({ name }) => key.includes(name) || name.includes(key));
    return match?.logo ?? null;
}

/** First, last, and the current page with its neighbors; null marks a gap. */
function getPageLinks(current: number, total: number): Array<number | null> {
    const pages = [...new Set([1, current - 1, current, current + 1, total])].filter((page) => page >= 1 && page <= total);
    return pages.flatMap((page, index) => (index > 0 && page - pages[index - 1] > 1 ? [null, page] : [page]));
}

export function JobsList({ jobs, companies }: { jobs: Job[]; companies: CompanySummary[] }) {
    const [currentPage, setCurrentPage] = useState(1);
    const [sponsored, setSponsored] = useState<ReturnType<typeof pickTwoSponsoredJobs>>(null);

    // Back to page 1 whenever the list changes. Done during render so the old page never shows.
    const [pagedList, setPagedList] = useState(jobs);
    if (pagedList !== jobs) {
        setPagedList(jobs);
        setCurrentPage(1);
    }

    const totalPages = Math.max(1, Math.ceil(jobs.length / PAGE_SIZE));
    const page = Math.min(currentPage, totalPages);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- random, so picking during SSR would break hydration
        setSponsored(pickTwoSponsoredJobs());
    }, [page]);

    const cards = useMemo(
        () =>
            jobs
                .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                .map((job) => <JobCard key={job.job_id} job={job} logoUrl={findLogo(companies, job.org)} />),
        [jobs, page, companies]
    );

    if (jobs.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-center">
                <Search className="h-6 w-6 text-gray-400 mb-3" />
                <p className="text-sm font-medium text-black">No jobs match your filters.</p>
                <p className="text-sm text-gray-500 mt-1">Try adjusting your search or clearing filters.</p>
            </div>
        );
    }

    const goToPage = (next: number) => {
        setCurrentPage(next);
        document.getElementById("jobs")?.scrollIntoView({ behavior: "smooth" });
    };
    const step = (next: number) => {
        const disabled = next < 1 || next > totalPages;
        return {
            disabled,
            onClick: () => goToPage(next),
            className: disabled ? "pointer-events-none opacity-50" : undefined,
        };
    };

    const withSponsored = [...cards];
    if (sponsored) {
        // Positions 5 and 15 in the finished list.
        withSponsored.splice(4, 0, <SponsoredJobCard key={`sponsored-1-${sponsored[0].id}`} job={sponsored[0]} />);
        withSponsored.splice(14, 0, <SponsoredJobCard key={`sponsored-2-${sponsored[1].id}`} job={sponsored[1]} />);
    }

    return (
        <div className="w-full flex flex-col gap-4">
            <div className="flex flex-col gap-2">{withSponsored}</div>
            {totalPages > 1 && (
                <Pagination>
                    <PaginationContent>
                        <PaginationItem>
                            <PaginationPrevious {...step(page - 1)} />
                        </PaginationItem>
                        {getPageLinks(page, totalPages).map((link, index) => (
                            <PaginationItem key={`${link}-${index}`}>
                                {link === null ? (
                                    <PaginationEllipsis />
                                ) : (
                                    <PaginationLink isActive={link === page} onClick={() => goToPage(link)}>
                                        {link}
                                    </PaginationLink>
                                )}
                            </PaginationItem>
                        ))}
                        <PaginationItem>
                            <PaginationNext {...step(page + 1)} />
                        </PaginationItem>
                    </PaginationContent>
                </Pagination>
            )}
            {sponsored && (
                <p className="text-xs text-gray-500">
                    Sponsored listings are referral partnerships — we may earn a bonus if
                    you&apos;re hired through them. This never affects your pay or application.
                </p>
            )}
        </div>
    );
}
