import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/Container";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
	title: "Email alerts | H1B Cap Exempt Jobs",
	robots: { index: false, follow: false },
};

export default function AlertsLayout({ children }: { children: React.ReactNode }) {
	return (
		<>
			{children}
			<Container className="pb-16">
				<Link href="/" className={buttonVariants({ variant: "outline" })}>Back to jobs</Link>
			</Container>
		</>
	);
}
