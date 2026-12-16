import Link from "next/link";
import { ExternalLink } from "@/components/ExternalLink";
import type { Company } from "@/lib/companyTypes";
import { splitList } from "@/lib/facets";
import type { HiringEmployer } from "@/lib/landingPages";

const HEADING = "text-[28px] xl:text-[22px] font-bold leading-8 xl:leading-7 tracking-[-0.02em] text-[#0A0A0A]";
const VISIBLE_EMPLOYERS = 10;

const approvals = (company: Company) => `${company.h1b_approvals.toLocaleString("en-US")} H-1B approvals`;

function EmployerRow({ employer, accent }: { employer: HiringEmployer; accent: string }) {
    const { name, path, count, company } = employer;
    return (
        <li className="border-b border-[#E8E8E8]">
            <Link href={`/jobs/${path}`} prefetch={false} className="group flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                    <span className="block text-[17px] xl:text-base font-medium leading-[22px] text-[#0A0A0A] group-hover:underline">{name}</span>
                    {company && <span className="mt-0.5 block text-[15px] xl:text-sm text-green-700">{approvals(company)}</span>}
                </span>
                <span className="shrink-0 text-xl font-bold tabular-nums" style={{ color: accent }}>{count}</span>
            </Link>
        </li>
    );
}

/** `jobLabel` heads the count column, e.g. "Research jobs". */
export function WhosHiring({ employers, jobLabel, accent }: { employers: HiringEmployer[]; jobLabel: string; accent: string }) {
    const rest = employers.slice(VISIBLE_EMPLOYERS);
    const years = [...new Set(employers.flatMap(({ company }) => (company ? [company.approvals_year] : [])))].sort();

    return (
        <section>
            <h2 className={HEADING}>Who&apos;s hiring</h2>
            <div className="flex justify-between border-b border-[#0A0A0A] pb-2.5 pt-3 text-sm text-gray-600">
                <span>Employer</span>
                <span>{jobLabel}</span>
            </div>
            <ul>{employers.slice(0, VISIBLE_EMPLOYERS).map((employer) => <EmployerRow key={employer.path} employer={employer} accent={accent} />)}</ul>
            {rest.length > 0 && (
                <details className="group">
                    <summary className="cursor-pointer list-none py-4 text-[15px] font-semibold hover:underline group-open:hidden [&::-webkit-details-marker]:hidden" style={{ color: accent }}>
                        See all {employers.length} employers
                    </summary>
                    <ul>{rest.map((employer) => <EmployerRow key={employer.path} employer={employer} accent={accent} />)}</ul>
                </details>
            )}
            {years.length > 0 && (
                <p className="mt-4 text-sm text-gray-600">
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
            <div>
                <h3 className="text-base font-semibold text-[#0A0A0A]">Why it&apos;s cap-exempt</h3>
                <p className="mt-1.5 text-[15px] leading-6 text-gray-600">{company.exemptiondetails}</p>
            </div>
            <div>
                <h3 className="border-b border-[#0A0A0A] pb-2.5 text-base font-semibold text-[#0A0A0A]">Roles it has sponsored</h3>
                <ul>
                    {splitList(company.jobtitles).slice(0, 6).map((title) => (
                        <li key={title} className="border-b border-[#E8E8E8] py-2.5 text-[15px] text-[#0A0A0A]">{title}</li>
                    ))}
                </ul>
            </div>
            <p className="flex gap-5 text-[15px] font-semibold text-[#0A0A0A]">
                <ExternalLink href={company.careers_url} className="underline underline-offset-4">Careers site</ExternalLink>
                <ExternalLink href={company.source} className="underline underline-offset-4">Approval data</ExternalLink>
            </p>
        </section>
    );
}
