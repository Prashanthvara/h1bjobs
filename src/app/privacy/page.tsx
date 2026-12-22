import Link from "next/link";
import { Container } from "@/components/Container";
import { PageHeader } from "@/components/PageHeader";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { buttonVariants } from "@/components/ui/button";
import { SITE_NAME } from "@/lib/copy";

export const metadata = { title: `Job alert privacy | ${SITE_NAME}` };

export default function PrivacyPage() {
	return (
		<>
			<PageHeader title="How we use your email" />
			<Container width="text" className="space-y-4 pb-16 leading-7">
				<p>We use your email address and the job alerts you choose to send confirmation links and matching openings. You do not need an account or immigration information. Signing up does not enroll you in marketing.</p>
				<h2 className="pt-6 text-2xl font-bold tracking-tight">What we keep</h2>
				<p>Supabase stores your address, selected criteria, confirmation dates and delivery history. Cloudflare hosts the site, checks submissions with Turnstile and delivers email. We count form activity and delivery outcomes to find problems. Our alert emails have no open tracking pixels.</p>
				<p>We use your IP address, network range and email domain to limit repeated requests. Rate-limit records expire after about two days. Unconfirmed alerts expire after seven days from the request or latest confirmation email, whichever is later.</p>
				<h2 className="pt-6 text-2xl font-bold tracking-tight">Your choices</h2>
				<p>Use “Change your alert” in an alert email to remove individual alerts. Unsubscribe stops all alerts immediately, although an email already in transit may arrive. We delete unsubscribed accounts and their delivery history after 30 days unless you sign up again.</p>
				<p>
					<UnbrokenTerms>
						{`After a bounce or complaint, we keep your address on a suppression list to prevent future sends. For help or deletion requests, reply to a job alert or write to ${SITE_NAME}, 70 N Gould St, Sheridan, WY 82801.`}
					</UnbrokenTerms>
				</p>
				<div className="pt-4">
					<Link href="/" className={buttonVariants({ variant: "outline" })}>Back to jobs</Link>
				</div>
			</Container>
		</>
	);
}
