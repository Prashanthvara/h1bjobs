"use client"

import type { ComponentType } from "react";
import Image from "next/image";
import Link from "next/link";
import { Building2, CheckCircle2, Globe, Instagram, Linkedin, MapPin } from "lucide-react";
import { CompanyJobCount } from "@/components/CompanyJobCount";
import { ExternalLink } from "@/components/ExternalLink";
import { NoMatches } from "@/components/NoMatches";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CompanyJobCount as JobCount, CompanyJobCounts } from "@/lib/companyJobCounts";
import type { Company } from "@/lib/companyTypes";
import { countLabel } from "@/lib/copy";
import { departmentStyle } from "@/lib/departmentColors";
import { safeHref } from "@/lib/safeHref";
import { cn } from "@/lib/utils";

const XIcon = ({ className }: { className?: string }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" fill="currentColor" />
    </svg>
);

interface Social {
    field: "website" | "linkedin_url" | "x_url" | "instagram_url";
    tooltip: string;
    label: string;
    Icon: ComponentType<{ className?: string }>;
}

const SOCIALS: Social[] = [
    { field: "website", tooltip: "Visit website", label: "Visit employer's website", Icon: Globe },
    { field: "linkedin_url", tooltip: "Visit LinkedIn", label: "Visit employer's LinkedIn profile", Icon: Linkedin },
    { field: "x_url", tooltip: "Visit X", label: "Visit employer's X profile", Icon: XIcon },
    { field: "instagram_url", tooltip: "Visit Instagram", label: "Visit employer's Instagram profile", Icon: Instagram },
];

const TEXT_LINK = "text-ink underline underline-offset-2";
const RAIL = "col-start-3 flex items-center justify-self-end";

const siteName = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
const trimmedParts = (value: string, separator: string) => value.split(separator).map((part) => part.trim());

function Logo({ company, className, iconClass }: { company: Company; className: string; iconClass: string }) {
    const alt = `${company.name} logo`;
    return (
        <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-control border bg-white", className)}>
            {company.logo_url ? (
                <Image src={company.logo_url} alt={alt} width={80} height={80} unoptimized className="object-contain p-1.5" />
            ) : (
                <Building2 className={cn("text-ink-muted", iconClass)} role="img" aria-label={alt} />
            )}
        </div>
    );
}

function Socials({ company }: { company: Company }) {
    return (
        <div className="flex">
            {SOCIALS.filter(({ field }) => safeHref(company[field])).map(({ field, tooltip, label, Icon }) => (
                <Tooltip key={field}>
                    <TooltipTrigger asChild>
                        <ExternalLink
                            href={company[field]}
                            className="flex size-11 items-center justify-center rounded-control text-ink-muted transition-colors hover:text-ink"
                            aria-label={label}
                        >
                            <Icon className="size-4" />
                        </ExternalLink>
                    </TooltipTrigger>
                    <TooltipContent>
                        <p>{tooltip}</p>
                    </TooltipContent>
                </Tooltip>
            ))}
        </div>
    );
}

function Tags({ company }: { company: Company }) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {trimmedParts(company.tags, ",").map((tag) => <Badge variant="outline" key={tag}>{tag}</Badge>)}
        </div>
    );
}

function Approvals({ company }: { company: Company }) {
    if (company.h1b_approvals === null) return null;
    return (
        <p className="flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-green-50 px-2.5 py-1.5 text-xs font-medium text-success">
            <CheckCircle2 aria-hidden className="size-3.5" />
            {countLabel(company.h1b_approvals, "H-1B approval", "H-1B approvals")}{company.approvals_year && ` (${company.approvals_year})`}
        </p>
    );
}

function ApplyLink({ company, className }: { company: Company; className: string }) {
    return (
        <ExternalLink href={company.careers_url} aria-label={`Apply to jobs at ${company.name}`} className={cn(buttonVariants(), className)}>
            Apply
        </ExternalLink>
    );
}

interface CardProps {
    company: Company;
    jobCount?: JobCount;
}

function Name({ company, jobCount, className }: CardProps & { className: string }) {
    return (
        <h3 className={cn("text-lg font-semibold text-ink", className)}>
            {jobCount ? <Link href={`/jobs/${jobCount.path}`} prefetch={false} className="hover:underline">{company.name}</Link> : company.name}
        </h3>
    );
}

function MobileSummary({ company, jobCount }: CardProps) {
    return (
        <div className="flex flex-col gap-2 md:hidden">
            <div className="flex items-start gap-3">
                <Logo company={company} className="size-12" iconClass="size-5" />
                <div className="flex min-h-12 min-w-0 flex-col justify-center">
                    <Name company={company} jobCount={jobCount} className="leading-6" />
                    <p className="mt-0.5 flex items-center gap-1 text-sm text-ink-muted">
                        <MapPin aria-hidden className="size-3.5 shrink-0" />
                        <span className="truncate">{company.location}</span>
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3">
                <div className="-ml-3.5"><Socials company={company} /></div>
                <Tags company={company} />
            </div>
            <div className="flex flex-col items-start">
                <CompanyJobCount count={jobCount} />
                <Approvals company={company} />
            </div>
            <ApplyLink company={company} className="mt-2 w-full" />
        </div>
    );
}

function DesktopSummary({ company, jobCount }: CardProps) {
    return (
        <div className="hidden grid-cols-[80px_minmax(0,1fr)_max-content] items-center gap-x-6 gap-y-2 md:grid">
            <div className="row-span-3 self-start"><Logo company={company} className="size-20" iconClass="size-8" /></div>

            <Name company={company} jobCount={jobCount} className="col-start-2 row-start-1" />
            <div className="col-start-2 row-start-2 -my-1.5 flex items-center gap-3 text-sm text-ink-muted">
                <p className="flex items-center gap-1.5 whitespace-nowrap">
                    <MapPin aria-hidden className="size-4" />
                    {company.location}
                </p>
                <Socials company={company} />
            </div>
            <div className="col-start-2 row-start-3"><Tags company={company} /></div>

            <div className={cn(RAIL, "row-start-1 -my-1.5")}><CompanyJobCount count={jobCount} /></div>
            <div className={cn(RAIL, "row-start-2")}>
                <Approvals company={company} />
            </div>
            <div className={cn(RAIL, "row-start-3")}><ApplyLink company={company} className="w-24" /></div>
        </div>
    );
}

export function CompanyDetails({ company }: { company: Company }) {
    const careers = <>{company.name} Careers</>;
    const careersLink = (
        <ExternalLink href={company.careers_url} className={TEXT_LINK} fallback={<span>{careers}</span>}>{careers}</ExternalLink>
    );
    const divider = <span aria-hidden className="mx-1">|</span>;

    return (
        <div className="px-4 pb-6 text-sm text-ink-muted md:px-6">
            <div className="border-t pt-4">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {company.exemptiondetails?.trim() && (
                        <div className="self-start rounded-control bg-blue-50 p-4">
                            <h4 className="mb-3 font-semibold text-ink">
                                <UnbrokenTerms>Why This Employer is H-1B Cap-Exempt</UnbrokenTerms>
                            </h4>
                            <p><UnbrokenTerms>{company.exemptiondetails}</UnbrokenTerms></p>
                            <p className="mt-2 font-medium text-success">
                                Benefit: Apply anytime without the lottery – more stability for your career!
                            </p>
                        </div>
                    )}

                    <div className="space-y-4">
                        {company.jobtitles && (
                            <div>
                                <span className="mb-1 block font-medium text-ink">Common Job Roles Sponsored:</span>
                                <ul className="list-disc space-y-1 pl-5">
                                    {trimmedParts(company.jobtitles, ", ").map((title) => <li key={title}>{title}</li>)}
                                </ul>
                            </div>
                        )}
                        <div>
                            <span className="mb-1 block font-medium text-ink">Fields Actively Hiring:</span>
                            <div className="flex flex-wrap gap-1.5">
                                {trimmedParts(company.department, ", ").map((department) => (
                                    <Badge key={department} variant="secondary" className="font-semibold" style={departmentStyle(department)}>
                                        {department}
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="mt-6 text-center">
                    Interested? Check {careersLink} page for open positions.
                    {safeHref(company.source) && (
                        <>
                            {divider}
                            <span className="font-medium">Approval data: </span>
                            <ExternalLink href={company.source} className={TEXT_LINK}>{siteName(company.source)}</ExternalLink>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

export function CompanyList({ companies, jobCounts }: { companies: Company[]; jobCounts: CompanyJobCounts }) {
    if (companies.length === 0) return <NoMatches subject="employers" />;

    return (
        <div className="flex flex-col gap-9">
            {companies.map((company) => (
                <Accordion key={company.id} type="single" collapsible className="w-full">
                    <AccordionItem value={company.id}>
                        <Card className="relative">
                            <CardContent className="p-4 pb-9 md:p-6 md:pb-9">
                                <MobileSummary company={company} jobCount={jobCounts[company.id]} />
                                <DesktopSummary company={company} jobCount={jobCounts[company.id]} />
                            </CardContent>
                            <div className="absolute bottom-0 left-1/2 z-10 -translate-x-1/2 translate-y-1/2">
                                <AccordionTrigger aria-label={`Read more about ${company.name}`}>Read More</AccordionTrigger>
                            </div>
                            <AccordionContent>
                                <CompanyDetails company={company} />
                            </AccordionContent>
                        </Card>
                    </AccordionItem>
                </Accordion>
            ))}
        </div>
    );
}
