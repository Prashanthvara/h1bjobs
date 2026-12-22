import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";

export const metadata = { title: "Job alert privacy | H1B Cap Exempt Jobs" };

export default function PrivacyPage() {
	return <div className="min-h-screen bg-white font-sans"><Header /><main className="mx-auto max-w-2xl space-y-6 px-7 py-12 md:py-16 leading-7 text-slate-800">
		<Link className="underline" href="/">Back to jobs</Link>
		<h1 className="text-3xl font-bold tracking-tight">How we use your email</h1>
		<p>We use your email address and the job alerts you choose to send confirmation links and matching openings. You do not need an account or immigration information. Signing up does not enroll you in marketing.</p>
		<h2 className="text-xl font-semibold">What we keep</h2>
		<p>Supabase stores your address, selected criteria, confirmation dates and delivery history. Cloudflare hosts the site, checks submissions with Turnstile and delivers email. We count form activity and delivery outcomes to find problems. Our alert emails have no open tracking pixels.</p>
		<p>We use your IP address, network range and email domain to limit repeated requests. Rate-limit records expire after about two days. Unconfirmed alerts expire after seven days from the request or latest confirmation email, whichever is later.</p>
		<h2 className="text-xl font-semibold">Your choices</h2>
		<p>Use “Change your alert” in an alert email to remove individual alerts. Unsubscribe stops all alerts immediately, although an email already in transit may arrive. We delete unsubscribed accounts and their delivery history after 30 days unless you sign up again.</p>
		<p>After a bounce or complaint, we keep your address on a suppression list to prevent future sends. For help or deletion requests, reply to a job alert or write to H1B Cap-Exempt Jobs, 70 N Gould St, Sheridan, WY 82801.</p>
	</main><Footer /></div>;
}
