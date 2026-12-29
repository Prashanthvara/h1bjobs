import { BrowseJobs } from "@/components/BrowseJobs";
import { CapExemptRules } from "@/components/CapExemptRules";
import { PageHeader } from "@/components/PageHeader";
import { ExploreTabs } from "@/components/ExploreTabs";
import { CompaniesClient } from "@/components/CompaniesClient";
import { PRIVATE_COMPANY, SPONSORSHIP, SponsorshipFaq, type Question } from "@/components/SponsorshipFaq";
import { buildCompanyJobCounts } from "@/lib/companyJobCounts";
import type { Company } from "@/lib/companyTypes";
import { countLabel } from "@/lib/copy";
import { splitList } from "@/lib/facets";
import { getLandingPages, isListed } from "@/lib/landingPages";
import { routeMetadata } from "@/lib/sharedMetadata";
import { fetchCompanies, fetchRecentLandingJobs, fetchVisaJobCount } from "@/lib/siteData";

export const revalidate = 3600;

export const generateMetadata = () => routeMetadata({
	title: "H-1B Cap-Exempt Employers List: Universities, Hospitals & Nonprofits",
	socialTitle: "H-1B Cap-Exempt Employers",
	description:
		"A list of H-1B cap-exempt universities, hospitals and nonprofits. See why each one qualifies, its H-1B approvals, and how many jobs it has open now.",
	path: "/companies",
	preview: "employers",
});

const nameList = new Intl.ListFormat("en-GB");

function questionsFor(companies: Company[]): Question[] {
	const hospitals = companies.filter(({ tags }) => splitList(tags).includes("Healthcare")).map(({ name }) => name);
	return [
		{
			question: "Are hospitals cap-exempt?",
			answer: `Some are. A hospital qualifies if it's part of a university, a nonprofit tied to one, or a nonprofit or government research organization.${
				hospitals.length > 0 ? ` The ones on this list are ${nameList.format(hospitals)}.` : ""
			}`,
		},
		{
			question: "Are all nonprofits cap-exempt?",
			answer: "No. A nonprofit has to be tied to a university or do research as a fundamental part of its work.",
		},
		{
			question: "Are K-12 schools cap-exempt?",
			answer: "Not as schools. They're excused from one H-1B filing fee, which is often mistaken for a cap exemption. A nonprofit school tied to a university can still qualify.",
		},
		{
			question: "Is there an official list of cap-exempt employers?",
			answer: "No. USCIS decides exemption petition by petition. Its public data shows each employer's approvals, but not which ones were cap-exempt.",
		},
		{
			question: "How do I check whether an employer is cap-exempt?",
			answer: "Ask its HR or international office whether it files cap-exempt H-1B petitions. If it's a nonprofit, ask which university it's tied to, or whether it files as a research organization.",
		},
		SPONSORSHIP,
		PRIVATE_COMPANY,
		{
			question: "Where do these numbers come from?",
			answer: "Open jobs are postings from the last 30 days on each employer's own job board. Approvals are USCIS first decisions for the employer's latest reported year, across all roles.",
		},
	];
}

export default async function CompaniesPage() {
	const [companies, jobCount, jobs] = await Promise.all([
		fetchCompanies(),
		fetchVisaJobCount(),
		fetchRecentLandingJobs(),
	]);

	const error = companies.error ?? jobs.error;
	if (error) throw new Error(`Refusing to cache an error page for the companies route: ${error}`);
	if (jobCount.error) console.error("visa job count query failed:", jobCount.error);

	const jobCounts = buildCompanyJobCounts(companies.rows, jobs.rows);
	const openJobs = ({ id }: Company) => jobCounts[id]?.open ?? 0;
	const employers = companies.rows.toSorted((a, b) => openJobs(b) - openJobs(a));
	const totalOpen = employers.reduce((total, employer) => total + openJobs(employer), 0);

	return (
		<>
			<PageHeader
				title="H-1B Cap-Exempt Employers List"
				intro={`${employers.length} universities, hospitals and nonprofits that can sponsor your H-1B at any time of year, with no lottery. They posted ${countLabel(totalOpen, "job", "jobs")} in the last 30 days.`}
			>
				<ExploreTabs active="companies" jobCount={jobCount.count} companyCount={employers.length} />
			</PageHeader>
			<CompaniesClient companies={employers} jobCounts={jobCounts} />
			<CapExemptRules />
			<SponsorshipFaq title="Common questions" questions={questionsFor(employers)} />
			<BrowseJobs title="Browse cap-exempt jobs" pages={getLandingPages(jobs.rows).filter(isListed)} />
		</>
	);
}
