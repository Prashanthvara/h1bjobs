import Link from "next/link";
import { Container } from "@/components/Container";
import { PageHeader } from "@/components/PageHeader";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { buttonVariants } from "@/components/ui/button";
import { SITE_NAME } from "@/lib/copy";
import { routeMetadata } from "@/lib/sharedMetadata";

export const generateMetadata = () => routeMetadata({
	title: `About ${SITE_NAME}`,
	description: "Who the site is for, where its jobs come from, and how each one is checked for H-1B sponsorship.",
	path: "/about",
	preview: "about",
});

const HEADING = "pt-6 text-2xl font-bold tracking-tight";

function Paragraph({ children }: { children: string }) {
	return <p><UnbrokenTerms>{children}</UnbrokenTerms></p>;
}

export default function About() {
	return (
		<>
			<PageHeader title={`About ${SITE_NAME}`} />
			<Container width="text" className="space-y-4 pb-16 leading-7">
				<Paragraph>
					{`${SITE_NAME} is a free job board for people who need H-1B sponsorship. It lists recent jobs at cap-exempt universities, hospitals and nonprofits in the United States. They can file for you at any time of year, with no lottery.`}
				</Paragraph>
				<h2 className={HEADING}>Where the jobs come from</h2>
				<Paragraph>
					We check each employer&apos;s own job board every day and list jobs from the last 30 days. You apply on the employer&apos;s site.
				</Paragraph>
				<h2 className={HEADING}>How we check each job</h2>
				<Paragraph>
					We leave out jobs that refuse sponsorship, require U.S. citizenship or a security clearance, or only accept H-1B transfers.
				</Paragraph>
				<Paragraph>
					If a posting doesn&apos;t mention sponsorship, we look for full-time, non-temporary jobs that need a specialized degree. That isn&apos;t a promise of sponsorship, so ask the employer early.
				</Paragraph>
				<h2 className={HEADING}>Where the employer details come from</h2>
				<p>
					Approval counts come from USCIS. The{" "}
					<Link href="/companies" className="underline underline-offset-4">employers list</Link>{" "}
					<UnbrokenTerms>says why each one is cap-exempt.</UnbrokenTerms>
				</p>
				<Paragraph>This is general information, not legal advice.</Paragraph>

				<div className="mt-12 rounded-card border bg-secondary p-6 md:p-8">
					<h2 className="text-2xl font-bold tracking-tight">
						<UnbrokenTerms>Ready to explore cap-exempt roles?</UnbrokenTerms>
					</h2>
					<p className="mb-6 mt-3">
						See the latest jobs at universities, hospitals and nonprofits.
					</p>
					<Link href="/" className={buttonVariants()}>See open jobs</Link>
				</div>
			</Container>
		</>
	);
}
