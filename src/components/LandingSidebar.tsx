import Link from "next/link";
import { ExternalLink } from "@/components/ExternalLink";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import type { Company } from "@/lib/companyTypes";
import { countLabel } from "@/lib/copy";
import { splitList } from "@/lib/facets";
import type { HiringEmployer } from "@/lib/landingPages";

const HEADING = "text-2xl xl:text-xl font-bold tracking-tight";
const VISIBLE_EMPLOYERS = 10;

function EmployerRow({ employer, accent }: { employer: HiringEmployer; accent: string }) {
    const { name, path, count, company } = employer;
    const approvals = company?.h1b_approvals ?? null;
    return (
        <li className="border-b">
            <Link href={`/jobs/${path}`} prefetch={false} className="group flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                    <span className="block text-base font-medium group-hover:underline">{name}</span>
                    {approvals !== null && (
                        <span className="mt-0.5 block text-sm text-success">
                            <UnbrokenTerms>{countLabel(approvals, "H-1B approval", "H-1B approvals")}</UnbrokenTerms>
                        </span>
                    )}
                </span>
                <span className="shrink-0 text-xl font-bold tabular-nums" style={{ color: accent }}>{count}</span>
            </Link>
        </li>
    );
}

/** `jobLabel` heads the count column, e.g. "Research jobs". */
export function WhosHiring({ employers, jobLabel, accent }: { employers: HiringEmployer[]; jobLabel: string; accent: string }) {
    const rest = employers.slice(VISIBLE_EMPLOYERS);
    const years = [...new Set(employers.flatMap(({ company }) =>
        company?.approvals_year && company.h1b_approvals !== null ? [company.approvals_year] : []
    ))].sort();

    return (
        <section>
            <h2 className={HEADING}>Who&apos;s hiring</h2>
            <div className="flex justify-between border-b border-ink pb-2.5 pt-3 text-sm text-ink-muted">
                <span>Employer</span>
                <span>{jobLabel}</span>
            </div>
            <ul>{employers.slice(0, VISIBLE_EMPLOYERS).map((employer) => <EmployerRow key={employer.path} employer={employer} accent={accent} />)}</ul>
            {rest.length > 0 && (
                <details className="group">
                    <summary className="cursor-pointer list-none py-4 text-sm font-semibold hover:underline group-open:hidden [&::-webkit-details-marker]:hidden" style={{ color: accent }}>
                        See all {countLabel(employers.length, "employer", "employers")}
                    </summary>
                    <ul>{rest.map((employer) => <EmployerRow key={employer.path} employer={employer} accent={accent} />)}</ul>
                </details>
            )}
            {years.length > 0 && (
                <p className="mt-4 text-sm text-ink-muted">
                    Approvals cover each employer&apos;s latest reported year, {years.join(" or ")}, across all roles.
                </p>
            )}
        </section>
    );
}

export function SponsorshipRecord({ company }: { company: Company }) {
    return (
        <section className="flex flex-col gap-6">
            <h2 className={HEADING}>Sponsorship record</h2>
            {company.exemptiondetails?.trim() && (
                <div>
                    <h3 className="text-base font-semibold"><UnbrokenTerms>Why it&apos;s cap-exempt</UnbrokenTerms></h3>
                    <p className="mt-1.5 text-base text-ink-muted"><UnbrokenTerms>{company.exemptiondetails}</UnbrokenTerms></p>
                </div>
            )}
            {company.jobtitles && (
                <div>
                    <h3 className="border-b border-ink pb-2.5 text-base font-semibold">Roles it has sponsored</h3>
                    <ul>
                        {splitList(company.jobtitles).slice(0, 6).map((title) => (
                            <li key={title} className="border-b py-2.5 text-base">{title}</li>
                        ))}
                    </ul>
                </div>
            )}
            <p className="flex gap-5 text-sm font-semibold">
                <ExternalLink href={company.careers_url} className="inline-flex min-h-11 items-center underline underline-offset-4">Careers site</ExternalLink>
                <ExternalLink href={company.source} className="inline-flex min-h-11 items-center underline underline-offset-4">Approval data</ExternalLink>
            </p>
        </section>
    );
}
