import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/Container";
import { PageHeader } from "@/components/PageHeader";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
	alternates: {
		canonical: "/about",
	},
};

const HEADING = "pt-6 text-2xl font-bold tracking-tight";

function Paragraph({ children }: { children: string }) {
	return <p><UnbrokenTerms>{children}</UnbrokenTerms></p>;
}

export default function About() {
	return (
		<>
			<PageHeader title="About H1B Cap Exempt Jobs" />
			<Container width="text" className="space-y-4 pb-16 leading-7">
				<Paragraph>
					H1B Cap Exempt Jobs is an aggregation platform built to help international professionals find visa-sponsored roles without the H-1B lottery uncertainty. The H-1B cap makes hiring competitive, but cap-exempt employers—universities, nonprofits, and research institutions—can sponsor without the lottery. I bring those opportunities together in one searchable experience.
				</Paragraph>
				<Paragraph>
					The site pairs employer insights (cap-exempt status, past approvals, departments, and hiring patterns) with aggregated job listings from those organizations. Whether you&apos;re an engineer, researcher, medical professional, or academic, the goal is the same: make visa-friendly roles easier to discover and faster to evaluate.
				</Paragraph>
				<h2 className={HEADING}>My Mission</h2>
				<Paragraph>
					My mission is to empower global talent by simplifying access to visa-sponsored opportunities and the employers most likely to support them. I believe candidates deserve clear, actionable information—so I focus on transparency, speed, and relevance rather than overwhelm.
				</Paragraph>
				<Paragraph>
					I strive to make this information easy to navigate with filters for location, skills, and recency, while still offering rich employer context like approvals, departments, and exemption reasons. The result is a job-first experience backed by trustworthy employer data.
				</Paragraph>
				<h2 className={HEADING}>What I Do</h2>
				<Paragraph>
					I maintain an up-to-date set of cap-exempt employers and continuously aggregate visa-sponsored job postings from their public job boards. Each employer card highlights approval history, roles, departments, and exemption status; each job card focuses on fast, actionable signals like location, tags, and posting date.
				</Paragraph>
				<Paragraph>
					Beyond the listings, I share guidance on visa sponsorship and how to evaluate employers. The platform evolves based on real user needs so it stays practical for anyone pursuing stable, lottery-free visa opportunities in the U.S.
				</Paragraph>
				<h2 className={HEADING}>FAQ</h2>
				<h3 className="text-lg font-semibold">How do you evaluate visa eligibility?</h3>
				<p>
					Each job gets a binary field called <span className="font-semibold">is_visa</span>. We start by assuming eligibility (set to 1), then look for evidence that the role is not eligible and set it to 0 if that evidence is clear.
				</p>
				<Paragraph>
					Explicit language always wins. If the description says sponsorship is not available, we mark the role as ineligible. If it clearly states sponsorship is available or encouraged, we mark it as eligible.
				</Paragraph>
				<Paragraph>
					When the posting is ambiguous, we use contextual signals. Part-time or seasonal roles are generally ineligible. Blue-collar roles (janitorial work, truck driving, and similar) are typically ineligible. Specialized or high-skill positions that require advanced degrees, STEM expertise, or specialized technical skills are more likely to be eligible.
				</Paragraph>
				<Paragraph>
					We also assess the qualifications and requirements, industry norms (technology, finance, healthcare are more likely to sponsor), and role seniority, since higher-level or specialized roles tend to be more favorable for sponsorship.
				</Paragraph>
				<Paragraph>
					The final decision weighs both explicit statements and contextual clues with a lawyer-like standard of reasoning. This is a best-effort assessment and not legal advice.
				</Paragraph>

				<div className="mt-12 rounded-card border bg-secondary p-6 md:p-8">
					<h2 className="text-2xl font-bold tracking-tight">
						<UnbrokenTerms>Ready to explore cap-exempt roles?</UnbrokenTerms>
					</h2>
					<p className="mb-6 mt-3">
						Browse hundreds of visa-sponsored positions at universities, research institutes, and non-profits.
					</p>
					<Link href="/" className={buttonVariants()}>Discover Open Roles</Link>
				</div>
			</Container>
		</>
	);
}
