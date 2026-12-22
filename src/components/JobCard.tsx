import type { ReactNode } from "react";
import { ExternalLink } from "@/components/ExternalLink";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { departmentStyle } from "@/lib/departmentColors";
import { splitList } from "@/lib/facets";
import { formatShortDate, isNewJob, normalizeJobLocations } from "@/lib/jobFilterUtils";
import type { Job } from "@/lib/jobTypes";
import type { SponsoredJob } from "@/lib/sponsoredJobs";
import { trackApply } from "@/lib/trackApply";
import { cn } from "@/lib/utils";

const MAX_SKILLS = 4;
const APPLY = "w-full sm:w-24";

interface CardLayoutProps {
    className?: string;
    title: string | null;
    /** "New" or "Sponsored", after the title. */
    label?: ReactNode;
    org: string | null;
    logoUrl: string | null;
    showEmployer?: boolean;
    /** Place and date. */
    details: ReactNode;
    fields?: string[];
    skills: string[];
    url: string | null;
    onApply?: () => void;
}

function CardLayout({ className, title, label, org, logoUrl, showEmployer = true, details, fields = [], skills, url, onApply }: CardLayoutProps) {
    const employer = org || "Employer not listed";
    const applyLabel = `Apply: ${title || "job"} at ${employer}`;

    return (
        <li
            className={cn(
                "grid items-start gap-x-3 gap-y-4 rounded-card border p-4 sm:items-center sm:gap-x-4 sm:px-5",
                showEmployer
                    ? "grid-cols-[44px_minmax(0,1fr)] sm:grid-cols-[52px_minmax(0,1fr)_auto]"
                    : "grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]",
                className
            )}
        >
            {showEmployer && (
                <div className="flex size-11 items-center justify-center overflow-hidden rounded-control border bg-white sm:size-13">
                    {logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- small local files; next/image would run the Worker for each
                        <img src={logoUrl} alt="" width={44} height={44} loading="lazy" className="size-9 object-contain sm:size-11" />
                    ) : (
                        <span aria-hidden className="text-lg font-bold text-ink-muted">{org ? org.charAt(0).toUpperCase() : "?"}</span>
                    )}
                </div>
            )}
            <div className="min-w-0 wrap-anywhere">
                {/* Inline, so the label follows the title's last word. */}
                <div className="text-lg leading-6">
                    <h3 className="mr-1 inline font-semibold text-ink">{title || "Job title not listed"}</h3>
                    {label && <> {label}</>}
                </div>
                {(showEmployer || details) && (
                    <p className="mt-1 text-sm text-ink-muted">
                        {showEmployer && <span className="block font-medium text-ink sm:inline">{employer}</span>}
                        {showEmployer && details && <span className="hidden sm:inline"> · </span>}
                        {details}
                    </p>
                )}
                {fields.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        {fields.map((field) => (
                            <Badge key={field} variant="secondary" className="max-w-full shrink whitespace-normal font-semibold" style={departmentStyle(field)}>
                                {field}
                            </Badge>
                        ))}
                    </div>
                )}
                {skills.length > 0 && <p className="mt-2 text-sm text-ink-muted">{skills.join(", ")}</p>}
            </div>
            <div className="col-span-full sm:col-span-1">
                <ExternalLink
                    href={url ?? ""}
                    onClick={onApply}
                    aria-label={applyLabel}
                    className={cn(buttonVariants(), APPLY)}
                    fallback={<Button disabled aria-label={applyLabel} className={APPLY}>Apply</Button>}
                >
                    Apply
                </ExternalLink>
            </div>
        </li>
    );
}

function formatPlace(location: Job["location"]) {
    const [first, ...rest] = normalizeJobLocations(location);
    return first && (rest.length ? `${first} +${rest.length} more` : first);
}

interface JobCardProps {
    job: Job;
    logoUrl: string | null;
    /** From getToday() on the server. */
    today: string;
    /** The page the card is on, as counted by trackApply. */
    source: string;
    /** Off on an employer's own page, where every card would repeat the same name and logo. */
    showEmployer?: boolean;
    /** Off on a field's own page. */
    showField?: boolean;
}

export function JobCard({ job, logoUrl, today, source, showEmployer, showField = true }: JobCardProps) {
    return (
        <CardLayout
            title={job.job_title}
            label={isNewJob(job.job_posting_date, today) && (
                <Badge variant="secondary" className="bg-green-50 align-middle font-semibold text-success">New</Badge>
            )}
            org={job.org}
            logoUrl={logoUrl}
            showEmployer={showEmployer}
            details={[formatPlace(job.location), formatShortDate(job.job_posting_date)].filter(Boolean).join(" · ")}
            fields={showField ? splitList(job.department) : []}
            skills={splitList(job.keywords).slice(0, MAX_SKILLS)}
            url={job.url}
            onApply={() => trackApply(source)}
        />
    );
}

export function SponsoredJobCard({ job }: { job: SponsoredJob }) {
    return (
        <CardLayout
            className="border-indigo-200 bg-indigo-50/50"
            title={job.title}
            label={<Badge variant="outline" className="border-indigo-200 bg-white align-middle">Sponsored</Badge>}
            org={job.org}
            logoUrl={job.logoUrl}
            details={<>Remote · <span className="font-semibold text-success tabular-nums">{job.pay}</span></>}
            skills={job.tags}
            url={job.url}
        />
    );
}
