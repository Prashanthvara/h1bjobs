"use client"

import { useEffect, useMemo, useState } from "react";
import { JobCard, SponsoredJobCard } from "@/components/JobCard";
import { NoMatches } from "@/components/NoMatches";
import { Pager } from "@/components/ui/pagination";
import { usePagedList } from "@/components/usePagedList";
import type { CompanySummary } from "@/lib/companyTypes";
import { findLogo } from "@/lib/findLogo";
import type { Job } from "@/lib/jobTypes";
import { pickTwoSponsoredJobs } from "@/lib/sponsoredJobs";

export function JobsList({ jobs, companies, today }: { jobs: Job[]; companies: CompanySummary[]; today: string }) {
    const { page, pageCount, items, goToPage } = usePagedList(jobs);
    const [sponsored, setSponsored] = useState<ReturnType<typeof pickTwoSponsoredJobs>>(null);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- random, so picking during SSR would break hydration
        setSponsored(pickTwoSponsoredJobs());
    }, [page]);

    const cards = useMemo(
        () => items.map((job) => <JobCard key={job.job_id} job={job} logoUrl={findLogo(companies, job.org)} today={today} source="home" />),
        [items, companies, today]
    );

    if (jobs.length === 0) return <NoMatches subject="jobs" />;

    const withSponsored = [...cards];
    if (sponsored) {
        // Positions 5 and 15 in the finished list.
        withSponsored.splice(4, 0, <SponsoredJobCard key={`sponsored-1-${sponsored[0].id}`} job={sponsored[0]} />);
        withSponsored.splice(14, 0, <SponsoredJobCard key={`sponsored-2-${sponsored[1].id}`} job={sponsored[1]} />);
    }

    return (
        <div className="w-full flex flex-col gap-4">
            <ul className="flex flex-col gap-2.5">{withSponsored}</ul>
            <Pager page={page} pageCount={pageCount} onChange={goToPage} />
            {sponsored && (
                <p className="text-xs text-ink-muted">
                    Sponsored listings are referral partnerships — we may earn a bonus if
                    you&apos;re hired through them. This never affects your pay or application.
                </p>
            )}
        </div>
    );
}
