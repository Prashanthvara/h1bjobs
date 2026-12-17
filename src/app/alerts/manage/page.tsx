import { getCloudflareContext } from "@opennextjs/cloudflare";
import { alertsConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";
import { verifyManageToken } from "@/lib/alerts/tokens";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function loadSubscriber(token: string) {
	const { env } = await getCloudflareContext({ async: true });
	const cfg = alertsConfig(env as Record<string, unknown>);
	const subscriberId = await verifyManageToken(token, cfg.tokenSecret, Math.floor(Date.now() / 1000));
	if (!subscriberId) return null;
	return createAlertsDb(cfg.supabaseUrl, cfg.serviceKey).manageList({ subscriberId });
}

export default async function ManagePage({ searchParams }: { searchParams: SearchParams }) {
	const { t, done, expired, error } = await searchParams;
	if (error === "1") {
		return (
			<>
				<h1>Something went wrong</h1>
				<p>Something went wrong, please try again.</p>
			</>
		);
	}
	const token = typeof t === "string" ? t : "";
	const subscriber = expired !== "1" && token ? await loadSubscriber(token).catch(() => undefined) : null;
	if (subscriber === undefined) {
		return (
			<>
				<h1>We couldn’t load your alerts</h1>
				<p>Please try again in a few minutes.</p>
			</>
		);
	}
	if (!subscriber) {
		return (
			<>
				<h1>This link has expired or is invalid</h1>
				<p>Use the manage alerts link in your latest job alert email.</p>
			</>
		);
	}

	const [local, domain] = subscriber.email.split("@");
	return (
		<>
			<h1>Manage your alerts</h1>
			<p className="break-all">{local[0]}•••@{domain}</p>
			{done === "1" && (
				<div role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">
					{subscriber.status === "unsubscribed" ? "You’re unsubscribed from all job alerts." : "Your alerts have been updated."}
				</div>
			)}
			{subscriber.alerts.length === 0 ? (
				<p>You have no job alerts.</p>
			) : (
				<ul className="divide-y border-y">
					{subscriber.alerts.map((alert) => (
						<li key={alert.id} className="flex items-center justify-between gap-3 py-3">
							<div className="min-w-0 break-words font-medium">
								{alert.kind === "all" ? "All new jobs" : `New ${alert.label}`}
								{alert.status === "pending" && <p className="text-sm font-normal">Awaiting confirmation</p>}
							</div>
							<form method="post" action="/api/alerts/manage">
								<input type="hidden" name="t" value={token} />
								<input type="hidden" name="action" value="remove" />
								<input type="hidden" name="alert" value={alert.id} />
								<button type="submit" aria-label={`Remove ${alert.label} alert`}
									className="min-h-11 cursor-pointer rounded-lg border px-4 text-sm font-semibold hover:bg-gray-50">
									Remove
								</button>
							</form>
						</li>
					))}
				</ul>
			)}
			{(subscriber.alerts.length > 0 || subscriber.status === "active") && (
				<form method="post" action="/api/alerts/manage">
					<input type="hidden" name="t" value={token} />
					<input type="hidden" name="action" value="unsubscribe" />
					<button type="submit" className="min-h-11 cursor-pointer font-medium text-red-700 hover:underline">
						Unsubscribe from everything
					</button>
				</form>
			)}
		</>
	);
}
