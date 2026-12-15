import Link from "next/link";
import type { CompanyJobCount as CompanyJobCountValue } from "@/lib/companyJobCounts";

interface CompanyJobCountProps {
    count?: CompanyJobCountValue;
    className?: string;
}

/**
 * `range=30d` is in the link because `open` covers 30 days. The empty text says "in our feed" because the
 * feed holds only the newest 1000 jobs, so the employer may well be hiring.
 */
export function CompanyJobCount({ count, className = "" }: CompanyJobCountProps) {
    if (!count) {
        return (
            <span className={`text-sm text-gray-400 ${className}`}>No recent openings in our feed</span>
        );
    }

    const openLabel = `${count.open.toLocaleString("en-US")} open ${count.open === 1 ? "job" : "jobs"}`;
    const recentLabel = `${count.recent.toLocaleString("en-US")} added this week`;

    return (
        <Link
            href={`/?org=${encodeURIComponent(count.org)}&range=30d`}
            className={`group inline-flex items-baseline gap-1.5 text-sm whitespace-nowrap ${className}`}
            aria-label={`View ${openLabel} at ${count.org}`}
        >
            <span
                className="self-center h-1.5 w-1.5 shrink-0 rounded-full bg-green-500 ring-3 ring-green-500/20"
                aria-hidden="true"
            />
            <span className="font-semibold text-green-700 group-hover:underline">{openLabel}</span>
            {count.recent > 0 && (
                <>
                    <span className="text-gray-300" aria-hidden="true">·</span>
                    <span className="text-gray-500">{recentLabel}</span>
                </>
            )}
        </Link>
    );
}
