import { notFound } from "next/navigation";
import { landingPreview, SITE_PREVIEWS, sitePreview } from "@/lib/linkPreview";
import { landingColors, loadLandingPage } from "@/lib/landingPageData";
import { getLandingPages, isListed } from "@/lib/landingPages";
import { drawPreview } from "@/lib/previewPicture";
import { fetchCompanies, fetchRecentLandingJobs, fetchVisaJobCount } from "@/lib/siteData";

// The scraper refreshes these with the pages they belong to, through POST /api/revalidate.
export const dynamic = "force-static";
export const revalidate = 86400;

export async function generateStaticParams() {
	const { rows, error } = await fetchRecentLandingJobs();
	if (error) throw new Error(`Could not list link previews: ${error}`);
	return [
		...SITE_PREVIEWS.map((page) => ({ slug: [page] })),
		...getLandingPages(rows).filter(isListed).map(({ path }) => ({ slug: ["jobs", ...path.split("/")] })),
	];
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string[] }> }) {
	const { slug } = await params;

	if (slug[0] === "jobs") {
		const { page, employers } = await loadLandingPage(slug.slice(1).join("/"));
		return drawPreview(landingPreview(page, employers, landingColors(page).backgroundColor));
	}

	const page = SITE_PREVIEWS.find((name) => name === slug.join("/"));
	if (!page) notFound();

	const [companies, jobs] = await Promise.all([fetchCompanies(), fetchVisaJobCount()]);
	const error = companies.error ?? jobs.error;
	if (error !== null || jobs.count === null) throw new Error(`Refusing to cache a link preview without its numbers: ${error}`);
	return drawPreview(sitePreview(page, jobs.count, companies.rows));
}
