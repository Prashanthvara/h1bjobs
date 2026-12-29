import Link from "next/link";
import { BrowseJobs } from "@/components/BrowseJobs";
import { HomeClient } from "@/components/HomeClient";
import { PRIVATE_COMPANY, SPONSORSHIP, SponsorshipFaq, type Question } from "@/components/SponsorshipFaq";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { nameList, SITE_NAME, TAGLINE } from "@/lib/copy";
import { rankJobs } from "@/lib/jobRanking";
import { getLandingPages, isListed, type LandingPage } from "@/lib/landingPages";
import { routeMetadata } from "@/lib/sharedMetadata";
import { fetchCompanySummaries, fetchRecentVisaJobs, fetchVisaJobCount } from "@/lib/siteData";
import { getSiteUrl } from "@/lib/siteUrl";
import { getToday } from "@/lib/today";

export const revalidate = 3600;

export const generateMetadata = () => routeMetadata({
	// Already at the top of Google for "h1b cap exempt jobs". Check Search Console before changing it.
	title: `${SITE_NAME} — ${TAGLINE}`,
	socialTitle: TAGLINE,
	description:
		"Current H-1B cap-exempt jobs at universities, hospitals and nonprofits that can sponsor you without the lottery. Browse by field, state or employer.",
	path: "/",
	preview: "home",
});

// Google takes a site's name from this, and only reads it on the home page.
const SITE_NAME_MARKUP = JSON.stringify({
	"@context": "https://schema.org",
	"@type": "WebSite",
	name: SITE_NAME,
	url: getSiteUrl(),
});

const TEXT_LINK = "underline underline-offset-4";

function questionsFor(pages: LandingPage[]): Question[] {
	const topFields = pages.filter(({ kind }) => kind === "field").slice(0, 3).map(({ name, count }) => `${name} (${count})`);
	return [
		{
			question: "What are H-1B cap-exempt jobs?",
			answer: (
				<>
					<UnbrokenTerms>
						Jobs at employers the yearly H-1B cap doesn&apos;t apply to: universities, nonprofits tied to them, and nonprofit or government research organizations. They can file for you in any month, with no lottery. See the
					</UnbrokenTerms>{" "}
					<Link href="/companies" className={TEXT_LINK}><UnbrokenTerms>H-1B cap-exempt employers list</UnbrokenTerms></Link>.
				</>
			),
		},
		{
			question: "Are they only for professors and researchers?",
			answer: `No. Staff jobs at these employers count too, including IT and software, if the job normally needs at least a bachelor's degree in a related field.${
				topFields.length > 0 ? ` The biggest fields here are ${nameList.format(topFields)}.` : ""
			}`,
		},
		{
			question: "Can I apply while on OPT or STEM OPT?",
			answer: "Yes, if the job relates directly to your degree. On STEM OPT, the employer must also use E-Verify, so check first.",
		},
		SPONSORSHIP,
		PRIVATE_COMPANY,
		{
			question: "Where do these jobs come from?",
			answer: (
				<>
					Each employer&apos;s own job board. We list jobs from the last 30 days and take out ones that say they won&apos;t sponsor. See{" "}
					<Link href="/about" className={TEXT_LINK}>how we check each job</Link>.
				</>
			),
		},
	];
}

export default async function HomePage() {
	const [jobs, companies, jobCount] = await Promise.all([
		fetchRecentVisaJobs(),
		fetchCompanySummaries(),
		fetchVisaJobCount(),
	]);

	if (jobs.error) throw new Error(`Refusing to cache an error page for the home route: ${jobs.error}`);
	if (jobCount.error) console.error("visa job count query failed:", jobCount.error);
	if (companies.error) console.error("company summary query failed:", companies.error);

	const landingPages = getLandingPages(jobs.rows).filter(isListed);

	return (
		<>
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SITE_NAME_MARKUP }} />
			<HomeClient
				today={getToday()}
				initialJobs={rankJobs(jobs.rows)}
				visaJobCount={jobCount.count}
				companies={companies.rows}
				companyCount={companies.error ? null : companies.rows.length}
			/>
			<SponsorshipFaq title="Common questions" questions={questionsFor(landingPages)} />
			{landingPages.length > 0 && <BrowseJobs title="Browse cap-exempt jobs" pages={landingPages} />}
		</>
	);
}
