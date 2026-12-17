import { getCloudflareContext } from "@opennextjs/cloudflare";
import { alertsConfig } from "@/lib/alerts/config";
import { verifyUnsubscribeToken } from "@/lib/alerts/tokens";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function getSubscriberId(token: string) {
	const { env } = await getCloudflareContext({ async: true });
	const cfg = alertsConfig(env as Record<string, unknown>);
	return verifyUnsubscribeToken(token, cfg.tokenSecret);
}

export default async function UnsubscribePage({ searchParams }: { searchParams: SearchParams }) {
	const { t, done, expired, error } = await searchParams;
	if (error === "1") {
		return (
			<>
				<h1>Something went wrong</h1>
				<p>Something went wrong, please try again.</p>
			</>
		);
	}
	if (expired !== "1" && done === "1") {
		return (
			<>
				<h1>You’re unsubscribed</h1>
				<p>You won’t receive any more job alerts. You can sign up again at any time.</p>
			</>
		);
	}

	const subscriberId = expired !== "1" && typeof t === "string" ? await getSubscriberId(t).catch(() => undefined) : null;
	if (subscriberId === undefined) {
		return (
			<>
				<h1>We couldn’t check this link</h1>
				<p>Please try again in a few minutes.</p>
			</>
		);
	}
	if (!subscriberId || typeof t !== "string") {
		return (
			<>
				<h1>This link has expired or is invalid</h1>
				<p>Use the unsubscribe link in your latest job alert email.</p>
			</>
		);
	}

	return (
		<>
			<h1>Unsubscribe from all job alerts?</h1>
			<p>This will stop all job alert emails. You can sign up again at any time.</p>
			<form method="post" action="/api/alerts/unsubscribe">
				<input type="hidden" name="t" value={t} />
				<button type="submit" className="min-h-11 w-full cursor-pointer rounded-lg bg-indigo-700 px-5 py-3 font-semibold text-white hover:bg-indigo-800">
					Unsubscribe from everything
				</button>
			</form>
		</>
	);
}
