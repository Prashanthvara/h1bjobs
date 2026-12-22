import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PageHeader } from "@/components/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { linkConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";
import { verifyManageToken } from "@/lib/alerts/tokens";
import { SITE_NAME } from "@/lib/copy";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: `Manage your alerts | ${SITE_NAME}` };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function loadSubscriber(token: string) {
	const { env } = await getCloudflareContext({ async: true });
	const cfg = linkConfig(env as Record<string, unknown>);
	const subscriberId = await verifyManageToken(token, cfg.tokenSecret, Math.floor(Date.now() / 1000));
	if (!subscriberId) return null;
	return createAlertsDb(cfg).manageList({ subscriberId });
}

export default async function ManagePage({ searchParams }: { searchParams: SearchParams }) {
	const { t, done, expired, error } = await searchParams;
	if (error === "1") {
		return <PageHeader title="Something went wrong" intro="Something went wrong, please try again." />;
	}
	const token = typeof t === "string" ? t : "";
	const subscriber = expired !== "1" && token ? await loadSubscriber(token).catch(() => undefined) : null;
	if (subscriber === undefined) {
		return <PageHeader title="We couldn’t load your alerts" intro="Please try again in a few minutes." />;
	}
	if (!subscriber) {
		return <PageHeader title="This link has expired or is invalid" intro="Use the manage alerts link in your latest job alert email." />;
	}

	const [local, domain] = subscriber.email.split("@");
	return (
		<PageHeader title="Manage your alerts" intro={<span className="break-all">{local[0]}•••@{domain}</span>}>
			<div className="max-w-2xl space-y-4">
				{done === "1" && (
					<div role="status" className="rounded-control border border-success px-4 py-3 font-medium text-success">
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
										className={buttonVariants({ variant: "outline" })}>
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
						<button type="submit" className={cn(buttonVariants({ variant: "text" }), "px-0 underline underline-offset-4")}>
							Unsubscribe from everything
						</button>
					</form>
				)}
			</div>
		</PageHeader>
	);
}
