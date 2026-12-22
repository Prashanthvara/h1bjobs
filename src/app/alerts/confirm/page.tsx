import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import Link from "next/link";
import { dbConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";
import { hashToken } from "@/lib/alerts/tokens";
import { pageUrl } from "@/lib/alerts/target";

export const dynamic = "force-dynamic";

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

const expiredLink = <>
	<h1>This link has expired or was already used</h1>
	<p>Confirmation links work for 7 days. If you haven’t confirmed your alert, sign up again for a new link.</p>
</>;
const retry = <>
	<h1>We couldn’t check this alert</h1>
	<p>Please reopen your email link and try again in a few minutes.</p>
</>;
const button = "block min-h-11 w-full cursor-pointer rounded-lg bg-indigo-700 px-5 py-3 text-center font-semibold text-white hover:bg-indigo-800";

export default async function ConfirmPage({ searchParams }: { searchParams: SearchParams }) {
	const { t, done, expired, error, added } = await searchParams;
	if (error === "1") return retry;
	if (expired === "1") return expiredLink;
	const now = new Date();
	if (typeof done === "string" && done) {
		const token = (await cookies()).get("__Host-alert-review")?.value;
		const scope = token && await database().then(async db => db.review(await hashToken(token), now)).catch(() => null);
		if (!scope) return <><h1>Confirmation session ended</h1><p>Any alerts you confirmed are still active. You can manage them from your next email.</p></>;
		const label = scope.kind === "all" ? "all jobs" : scope.label;
		return <>
			<h1>Alert confirmed</h1>
			<p>We’ll email you about {label} on Mondays and Thursdays when there are new matches. Your next possible email is {nextSend(now)}.</p>
			<Link className={button} href={`/${pageUrl("", scope.kind, scope.value).slice(1)}`}>Browse {label}</Link>
			{added === "1" && <p role="status">Your additional alert is now active.</p>}
			{scope.pending.length > 0 && <section className="space-y-3 border-t pt-5">
				<h2 className="font-semibold">Other requests for this address</h2>
				<p>Only confirm the ones you asked for. These choices expire after 10 minutes.</p>
				{scope.pending.map(pending => <form key={pending.id} method="post" action="/api/alerts/confirm">
					<button className="min-h-11 w-full cursor-pointer rounded-lg border p-3 text-left font-semibold" name="approve" value={pending.id}>
						Confirm {pending.label === "jobs" ? "all jobs" : pending.label}
					</button>
				</form>)}
			</section>}
		</>;
	}
	if (typeof t !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(t)) return expiredLink;
	const preview = await database().then(async db => db.previewConfirmation(await hashToken(t), now)).catch(() => undefined);
	if (preview === undefined) return retry;
	if (!preview) return expiredLink;
	return <>
		<h1>Confirm your job alert</h1>
		<p>Get email about <strong>{preview.label === "jobs" ? "all jobs" : preview.label}</strong> on Mondays and Thursdays, only when there’s something new.</p>
		<form method="post" action="/api/alerts/confirm">
			<input type="hidden" name="t" value={t} />
			<button type="submit" className={button}>Confirm my alert</button>
		</form>
		<p className="text-sm">If you didn’t ask for this alert, you can close this page.</p>
	</>;
}
