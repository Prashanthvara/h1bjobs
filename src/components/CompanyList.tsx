"use client"

import type { ComponentType } from "react";
import Image from "next/image";
import { Building2, CheckCircle2, Globe, Instagram, Linkedin, MapPin } from "lucide-react";
import { CompanyJobCount } from "@/components/CompanyJobCount";
import { ExternalLink } from "@/components/ExternalLink";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CompanyJobCount as JobCount, CompanyJobCounts } from "@/lib/companyJobCounts";
import type { Company } from "@/lib/companyTypes";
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
    name: string;
    tooltip: string;
    label: string;
    Icon: ComponentType<{ className?: string }>;
    hover: string;
    focus: string;
}

const SOCIALS: Social[] = [
    { field: "website", name: "Website", tooltip: "Visit website", label: "Visit company's website", Icon: Globe, hover: "hover:text-blue-600", focus: "focus:text-blue-600" },
    { field: "linkedin_url", name: "LinkedIn", tooltip: "Visit LinkedIn", label: "Visit company's LinkedIn profile", Icon: Linkedin, hover: "hover:text-blue-700", focus: "focus:text-blue-700" },
    { field: "x_url", name: "X", tooltip: "Visit X", label: "Visit company's X profile", Icon: XIcon, hover: "hover:text-black", focus: "focus:text-black" },
    { field: "instagram_url", name: "Instagram", tooltip: "Visit Instagram", label: "Visit company's Instagram profile", Icon: Instagram, hover: "hover:text-pink-600", focus: "focus:text-pink-600" },
];

const TEXT_LINK = "text-blue-600 hover:underline";
const APPROVALS = "flex items-center gap-1.5 bg-green-50 text-green-700 py-1.5 rounded-full font-medium";
const RAIL = "flex items-center md:col-start-3 md:justify-end md:self-center";

const trimmedParts = (value: string, separator: string) => value.split(separator).map((part) => part.trim());

interface LogoProps {
    company: Company;
    size: number;
    className: string;
    imageClass: string;
    iconClass: string;
}

function Logo({ company, size, className, imageClass, iconClass }: LogoProps) {
    const alt = `${company.name} logo`;
    return (
        <div className={cn("shrink-0 bg-gray-50 border border-gray-100 flex overflow-hidden", className)}>
            {company.logo_url ? (
                <Image src={company.logo_url} alt={alt} width={size} height={size} unoptimized className={cn("object-contain", imageClass)} />
            ) : (
                <Building2 className={cn("text-gray-400", iconClass)} role="img" aria-label={alt} />
            )}
        </div>
    );
}

interface CardProps {
    company: Company;
    jobCount?: JobCount;
}

function MobileSummary({ company, jobCount }: CardProps) {
    return (
        <div className="flex flex-col gap-3 md:hidden">
            <div className="flex items-start gap-3">
                <Logo
                    company={company}
                    size={48}
                    className="h-12 w-12 rounded-lg items-center justify-center"
                    imageClass="p-1.5"
                    iconClass="h-5 w-5"
                />
                <div className="flex flex-col min-w-0 justify-center min-h-12">
                    <h4 className="font-bold text-base text-gray-900 leading-tight">{company.name}</h4>
                    <div className="flex items-center gap-1 text-xs text-gray-500 mt-1">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{company.location}</span>
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="-ml-2.5 flex items-center shrink-0">
                    {SOCIALS.map(({ field, label, Icon, hover }) => (
                        <ExternalLink key={field} href={company[field]} className={cn("p-2.5 text-gray-500", hover)} aria-label={label}>
                            <Icon className="h-4 w-4" />
                        </ExternalLink>
                    ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {trimmedParts(company.tags, ",").map((tag) => (
                        <Badge variant="secondary" key={tag} className="text-xs px-2 py-0.5 font-normal bg-gray-100 text-gray-600 hover:bg-gray-200 border-0">
                            {tag}
                        </Badge>
                    ))}
                </div>
            </div>

            <CompanyJobCount count={jobCount} className="text-[13px]" />

            <div className="flex items-center justify-between mt-1 gap-2">
                <div className={cn(APPROVALS, "px-2 min-[375px]:px-2.5 text-[11px] min-[375px]:text-xs shrink-0")}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{company.h1b_approvals} Approvals ({company.approvals_year})</span>
                </div>
                <ExternalLink href={company.careers_url}>
                    <Button size="sm" className="h-10 px-3 min-[375px]:px-5 text-sm font-semibold shadow-sm">Apply</Button>
                </ExternalLink>
            </div>
        </div>
    );
}

function DesktopSummary({ company, jobCount }: CardProps) {
    return (
        <div className="hidden md:grid md:grid-cols-[75px_minmax(10px,1fr)_max-content] md:auto-rows-min md:gap-x-6 md:gap-y-1 md:items-start">
            <div className="md:row-span-3 md:block">
                <Logo company={company} size={80} className="md:h-20 md:w-20 rounded-xl" imageClass="p-2" iconClass="md:h-8 md:w-8 m-auto" />
            </div>

            <div className="md:contents">
                <h4 className="font-bold text-lg text-gray-900 m-0 md:col-start-2 md:row-start-1 md:self-center">{company.name}</h4>
                <div className="flex items-center gap-2 text-sm text-gray-600 md:col-start-2 md:row-start-2 md:self-center">
                    <MapPin className="h-4 w-4" />
                    <span className="whitespace-nowrap">{company.location}</span>
                    <span className="hidden text-gray-400 mx-1 lg:inline">|</span>
                    <div className="flex items-center lg:gap-2">
                        {SOCIALS.filter(({ field }) => safeHref(company[field])).map(({ field, name, tooltip, label, Icon, hover, focus }) => (
                            <Tooltip key={field}>
                                <TooltipTrigger asChild>
                                    <ExternalLink
                                        href={company[field]}
                                        className={cn("p-2 text-gray-400 transition-colors", hover, focus)}
                                        aria-label={label}
                                    >
                                        <Icon className="h-4 w-4" />
                                        <span className="sr-only">{name}</span>
                                    </ExternalLink>
                                </TooltipTrigger>
                                <TooltipContent>
                                    <p>{tooltip}</p>
                                </TooltipContent>
                            </Tooltip>
                        ))}
                    </div>
                </div>
                <div className="flex flex-wrap gap-2 md:col-start-2 md:row-start-3 md:self-center">
                    {trimmedParts(company.tags, ",").map((tag) => (
                        <Badge variant="outline" key={tag} className="text-sm">{tag}</Badge>
                    ))}
                </div>
            </div>

            <div className={cn(RAIL, "md:row-start-1")}>
                <CompanyJobCount count={jobCount} />
            </div>
            <div className={cn(RAIL, "md:row-start-2")}>
                <div
                    className={cn(APPROVALS, "px-3 text-[13px] whitespace-nowrap")}
                    role="status"
                    aria-label={`${company.h1b_approvals} H1B visa approvals in ${company.approvals_year}`}
                >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{company.h1b_approvals} H1B Approvals ({company.approvals_year})</span>
                </div>
            </div>
            <div className={cn(RAIL, "md:row-start-3")}>
                <ExternalLink href={company.careers_url}>
                    <Button
                        size="sm"
                        className="h-8 px-4 text-xs font-semibold focus:ring-2 focus:ring-blue-500"
                        aria-label={`Apply to jobs at ${company.name}`}
                    >
                        Apply
                    </Button>
                </ExternalLink>
            </div>
        </div>
    );
}

function Details({ company }: { company: Company }) {
    const careers = <>{company.name} Careers</>;
    const careersLink = (
        <ExternalLink href={company.careers_url} className={TEXT_LINK} fallback={<span>{careers}</span>}>{careers}</ExternalLink>
    );
    const divider = <span className="text-gray-400 mx-1">|</span>;

    return (
        <div className="px-4 md:px-6 pb-6 pt-0">
            <div className="border-t border-gray-100 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                    <div className="bg-blue-50 p-4 rounded-lg">
                        <h5 className="font-semibold text-blue-900 mb-3 flex items-center">Why This Employer is H-1B Cap-Exempt</h5>
                        <p className="text-gray-700">{company.exemptiondetails}</p>
                        <p className="mt-2 text-sm text-green-600 font-medium">
                            Benefit: Apply anytime without the lottery – more stability for your career!
                        </p>
                    </div>

                    <div>
                        <div className="space-y-4 text-gray-600">
                            <div>
                                <span className="font-medium block mb-1">Common Job Roles Sponsored:</span>
                                <ul className="list-disc pl-5 space-y-1">
                                    {trimmedParts(company.jobtitles, ", ").map((title) => <li key={title}>{title}</li>)}
                                </ul>
                            </div>
                            <div>
                                <span className="font-medium block mb-1">Departments Actively Hiring:</span>
                                <div className="flex flex-wrap gap-2">
                                    {trimmedParts(company.department, ", ").map((department) => (
                                        <span key={department} className="px-3 py-1 rounded-full text-sm font-medium" style={departmentStyle(department)}>
                                            {department}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="mt-6 text-center text-sm text-gray-500">
                    Interested? Check {careersLink} page for open positions.
                    {divider}
                    <span className="font-medium">Sources: </span>
                    <ExternalLink href={company.source} className={TEXT_LINK} fallback={<span>H-1BVisaJobs</span>}>H-1BVisaJobs</ExternalLink>
                    {divider}
                    <ExternalLink href="https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub" className={TEXT_LINK}>USCIS</ExternalLink>
                </div>
            </div>
        </div>
    );
}

export function CompanyList({ companies, jobCounts }: { companies: Company[]; jobCounts: CompanyJobCounts }) {
    return (
        <div className="flex flex-col gap-8 md:gap-6">
            {companies.map((company) => (
                <Accordion key={company.id} type="single" collapsible className="w-full">
                    <AccordionItem value={company.id} className="border-none">
                        <Card className="hover:shadow-md transition-all border-gray-100 overflow-visible relative group">
                            <CardContent className="p-4 pb-8 md:p-6 md:pb-7">
                                <MobileSummary company={company} jobCount={jobCounts[company.id]} />
                                <DesktopSummary company={company} jobCount={jobCounts[company.id]} />
                            </CardContent>
                            <div className="absolute left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 z-10">
                                <AccordionTrigger className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 py-2.5 md:py-1.5 px-4 hover:no-underline bg-white border border-gray-200 rounded-full shadow-sm">
                                    <span>Read More</span>
                                </AccordionTrigger>
                            </div>
                            <AccordionContent>
                                <Details company={company} />
                            </AccordionContent>
                        </Card>
                    </AccordionItem>
                </Accordion>
            ))}
        </div>
    );
}
