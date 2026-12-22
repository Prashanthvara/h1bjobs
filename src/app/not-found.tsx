import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found | H1B Cap Exempt Jobs" };

export default function NotFound() {
	return (
		<PageHeader
			title="We can't find that page"
			intro="The job or page may have been removed. Current openings are on the home page."
		>
			<Link href="/" className={buttonVariants()}>See all jobs</Link>
		</PageHeader>
	);
}
