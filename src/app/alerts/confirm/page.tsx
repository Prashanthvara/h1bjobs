import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { buttonVariants } from "@/components/ui/button";
import { dbConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";
import { hashToken } from "@/lib/alerts/tokens";
import { pageUrl } from "@/lib/alerts/target";
import { SITE_NAME } from "@/lib/copy";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: `Confirm your alert | ${SITE_NAME}` };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function database() {
	const { env } = await getCloudflareContext({ async: true });
	const cfg = dbConfig(env as Record<string, unknown>);
	return createAlertsDb(cfg);
}

function nextSend(now: Date) {
	const next = new Date(now);
	next.setUTCHours(11, 0, 0, 0);
	while (next <= now || ![1, 4].includes(next.getUTCDay())) next.setUTCDate(next.getUTCDate() + 1);
	return next.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

const expiredLink = <PageHeader
	title="This link has expired or was already used"
	intro="Confirmation links work for 7 days. If you haven’t confirmed your alert, sign up again for a new link."
/>;
const retry = <PageHeader
	title="We couldn’t check this alert"
	intro="Please reopen your email link and try again in a few minutes."
/>;
// Alert names can be long, so these wrap.
const button = cn(buttonVariants(), "whitespace-normal text-center");

export default async function ConfirmPage({ searchParams }: { searchParams: SearchParams }) {
	const { t, done, expired, error, added } = await searchParams;
	if (error === "1") return retry;
	if (expired === "1") return expiredLink;
	const now = new Date();
	if (typeof done === "string" && done) {
		const token = (await cookies()).get("__Host-alert-review")?.value;
		const scope = token && await database().then(async db => db.review(await hashToken(token), now)).catch(() => null);
		if (!scope) return <PageHeader title="Confirmation session ended" intro="Any alerts you confirmed are still active. You can manage them from your next email." />;
		const label = scope.kind === "all" ? "all jobs" : scope.label;
		return (
			<PageHeader
				title="Alert confirmed"
				intro={`We’ll email you about ${label} on Mondays and Thursdays when there are new matches. Your next possible email is ${nextSend(now)}.`}
			>
				<Link className={button} href={`/${pageUrl("", scope.kind, scope.value).slice(1)}`}>Browse {label}</Link>
				{added === "1" && <p role="status" className="mt-4">Your additional alert is now active.</p>}
				{scope.pending.length > 0 && <section className="mt-8 max-w-2xl space-y-3 border-t pt-6">
					<h2 className="text-xl font-semibold">Other requests for this address</h2>
					<p>Only confirm the ones you asked for. These choices expire after 10 minutes.</p>
					{scope.pending.map(pending => <form key={pending.id} method="post" action="/api/alerts/confirm">
						<button className={cn(buttonVariants({ variant: "outline" }), "w-full justify-start whitespace-normal text-left")} name="approve" value={pending.id}>
							Confirm {pending.label === "jobs" ? "all jobs" : pending.label}
						</button>
					</form>)}
				</section>}
			</PageHeader>
		);
	}
	if (typeof t !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(t)) return expiredLink;
	const preview = await database().then(async db => db.previewConfirmation(await hashToken(t), now)).catch(() => undefined);
	if (preview === undefined) return retry;
	if (!preview) return expiredLink;
	const label = preview.label === "jobs" ? "all jobs" : preview.label;
	return (
		<PageHeader
			title="Confirm your job alert"
			intro={<>Get email about <strong><UnbrokenTerms>{label}</UnbrokenTerms></strong> on Mondays and Thursdays, only when there’s something new.</>}
		>
			<form method="post" action="/api/alerts/confirm">
				<input type="hidden" name="t" value={t} />
				<button type="submit" className={button}>Confirm my alert</button>
			</form>
			<p className="mt-4 text-sm text-ink-muted">If you didn’t ask for this alert, you can close this page.</p>
		</PageHeader>
	);
}
