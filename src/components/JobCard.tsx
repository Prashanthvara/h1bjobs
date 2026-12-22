import type { ReactNode } from "react";
import Image from "next/image";
import { ExternalLink } from "@/components/ExternalLink";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { departmentStyle } from "@/lib/departmentColors";
import { splitList } from "@/lib/facets";
import { formatJobDate, isNewJob, normalizeJobLocations, parseJobDate } from "@/lib/jobFilterUtils";
import type { Job } from "@/lib/jobTypes";
import type { SponsoredJob } from "@/lib/sponsoredJobs";
import { trackApply } from "@/lib/trackApply";
import { cn } from "@/lib/utils";

const MAX_KEYWORDS = 5;

const TITLE = "min-w-0 font-semibold text-lg text-black leading-snug wrap-anywhere";
const LOGO = "h-9 w-9 md:h-13 md:w-13 lg:h-15 lg:w-15 rounded-lg flex items-center justify-center";
const TAG = "text-xs font-medium border-0 py-1 px-2.5 max-w-full shrink whitespace-normal wrap-anywhere";
const APPLY = "h-9 px-6 text-sm font-bold shadow-sm w-full md:w-auto text-white rounded-lg";

interface CardShellProps {
    className: string;
    corner?: ReactNode;
    logo: ReactNode;
    title: ReactNode;
    /** Shown on one line, separated by dots. */
    meta: ReactNode[];
    tags: ReactNode;
    apply: ReactNode;
}

function CardShell({ className, corner, logo, title, meta, tags, apply }: CardShellProps) {
    return (
        <Card className={cn("hover:shadow-sm transition-all", className)}>
            {corner}
            <CardContent className="p-4 md:p-5">
                <div className="flex items-start md:items-center gap-3 md:gap-4">
                    <div className="shrink-0">{logo}</div>
                    <div className="flex-1 min-w-0">
                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                            <div className="min-w-0">
                                {title}
                                {/* Every entry has a dot before it; the ones that start a line are clipped off. */}
                                <div className="text-sm text-black mt-1.5 overflow-hidden">
                                    <div className="-ml-4 flex flex-wrap items-center gap-y-1.5">
                                        {meta.map((entry, index) => (
                                            <span key={index} className="relative pl-4 before:absolute before:left-1.5 before:text-gray-400 before:content-['·']">
                                                {entry}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                                {tags && <div className="mt-3 flex flex-wrap gap-1.5">{tags}</div>}
                            </div>
                            <div className="shrink-0">{apply}</div>
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

function Logo({ src, org, className }: { src: string; org: string | null; className: string }) {
    return (
        <div className={cn(LOGO, "border bg-white overflow-hidden", className)}>
            <Image src={src} alt={`${org} logo`} width={52} height={52} unoptimized className="object-contain p-1" />
        </div>
    );
}

function formatLocations(locations: string[]) {
    if (locations.length === 0) return "Location not listed";
    const shown = locations.slice(0, 2).join(" · ");
    return locations.length > 2 ? `${shown} +${locations.length - 2} more` : shown;
}

export function JobCard({ job, logoUrl, today }: { job: Job; logoUrl: string | null; today: string }) {
    const keywords = splitList(job.keywords);
    const departments = splitList(job.department);
    const posted = parseJobDate(job.job_posting_date);

    return (
        <CardShell
            className="border-gray-200"
            logo={
                logoUrl ? (
                    <Logo src={logoUrl} org={job.org} className="border-gray-200" />
                ) : (
                    <div className={cn(LOGO, "bg-indigo-50")}>
                        <span className="text-sm md:text-base lg:text-lg font-bold text-indigo-900">
                            {job.org ? job.org.charAt(0).toUpperCase() : "?"}
                        </span>
                    </div>
                )
            }
            title={
                <div className="flex items-baseline gap-2.5">
                    <h4 className={TITLE}>{job.job_title || "Job title not listed"}</h4>
                    {isNewJob(job.job_posting_date, today) && (
                        <Badge variant="secondary" className="text-xs bg-green-50 text-green-700 border-0 shrink-0 font-semibold">
                            New
                        </Badge>
                    )}
                </div>
            }
            meta={[
                <span key="org" className="font-medium">{job.org || "Organization"}</span>,
                <span key="locations">{formatLocations(normalizeJobLocations(job.location))}</span>,
                <span key="date">{posted ? formatJobDate(posted) : job.job_posting_date || "Date not listed"}</span>,
            ]}
            tags={
                (departments.length > 0 || keywords.length > 0) && (
                    <>
                        {departments.map((department) => (
                            <Badge key={department} variant="secondary" className={cn(TAG, "font-semibold")} style={departmentStyle(department)}>
                                {department}
                            </Badge>
                        ))}
                        {keywords.slice(0, MAX_KEYWORDS).sort((a, b) => a.length - b.length).map((keyword) => (
                            <Badge key={keyword} variant="secondary" className={cn(TAG, "bg-gray-100 text-black")}>
                                {keyword}
                            </Badge>
                        ))}
                        {keywords.length > MAX_KEYWORDS && (
                            <Badge variant="secondary" className={cn(TAG, "bg-gray-100 text-gray-500")}>
                                +{keywords.length - MAX_KEYWORDS} more
                            </Badge>
                        )}
                    </>
                )
            }
            apply={
                <ExternalLink
                    href={job.url ?? ""}
                    onClick={() => trackApply("home")}
                    fallback={<Button size="sm" className={cn(APPLY, "bg-black")} disabled>Apply</Button>}
                >
                    <Button size="sm" className={cn(APPLY, "bg-black hover:bg-gray-800")}>Apply</Button>
                </ExternalLink>
            }
        />
    );
}

export function SponsoredJobCard({ job }: { job: SponsoredJob }) {
    return (
        <CardShell
            className="relative border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-white"
            corner={
                <span className="absolute top-2.5 right-3.5 text-[10px] font-semibold uppercase tracking-widest text-indigo-500 bg-indigo-50 border border-indigo-200 rounded-md px-1.5 py-0.5">
                    Sponsored
                </span>
            }
            logo={<Logo src={job.logoUrl} org={job.org} className="border-indigo-200" />}
            title={<h4 className={cn(TITLE, "pr-20 md:pr-24")}>{job.title}</h4>}
            meta={[
                <span key="org" className="font-medium">{job.org}</span>,
                <span key="location">Remote</span>,
                <span key="pay" className="font-semibold text-green-700 tabular-nums">{job.pay}</span>,
            ]}
            tags={job.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className={cn(TAG, "bg-indigo-100 text-indigo-800")}>
                    {tag}
                </Badge>
            ))}
            apply={
                <ExternalLink href={job.url}>
                    <Button size="sm" className={cn(APPLY, "bg-indigo-700 hover:bg-indigo-800")}>Apply</Button>
                </ExternalLink>
            }
        />
    );
}
