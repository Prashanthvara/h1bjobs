import Link from "next/link";
import type { CompanyJobCount as CompanyJobCountValue } from "@/lib/companyJobCounts";
import { countLabel } from "@/lib/copy";

interface CompanyJobCountProps {
    count?: CompanyJobCountValue;
}

export function CompanyJobCount({ count }: CompanyJobCountProps) {
    if (!count) {
        return (
            <span className="text-sm text-ink-muted">No recent openings</span>
        );
    }

    const openLabel = countLabel(count.open, "open job", "open jobs");
    const recentLabel = `${count.recent.toLocaleString("en-US")} added this week`;

    return (
        <Link
            href={`/jobs/${count.path}`}
            prefetch={false}
            className="group inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap text-sm"
            aria-label={`View ${openLabel} at ${count.org}`}
        >
            <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-green-500 ring-3 ring-green-500/20"
                aria-hidden="true"
            />
            <span className="font-semibold text-success group-hover:underline">{openLabel}</span>
            {count.recent > 0 && (
                <>
                    <span className="text-ink-muted" aria-hidden="true">·</span>
                    <span className="text-ink-muted">{recentLabel}</span>
                </>
            )}
        </Link>
    );
}
