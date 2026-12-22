import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PageHeader } from "@/components/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { linkConfig } from "@/lib/alerts/config";
import { verifyUnsubscribeToken } from "@/lib/alerts/tokens";
import { SITE_NAME } from "@/lib/copy";

export const dynamic = "force-dynamic";
export const metadata = { title: `Unsubscribe | ${SITE_NAME}` };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function getSubscriberId(token: string) {
	const { env } = await getCloudflareContext({ async: true });
	const cfg = linkConfig(env as Record<string, unknown>);
	return verifyUnsubscribeToken(token, cfg.tokenSecret);
}

export default async function UnsubscribePage({ searchParams }: { searchParams: SearchParams }) {
	const { t, done, expired, error } = await searchParams;
	if (error === "1") {
		return <PageHeader title="Something went wrong" intro="Something went wrong, please try again." />;
	}
	if (expired !== "1" && done === "1") {
		return <PageHeader title="You’re unsubscribed" intro="You won’t receive any more job alerts. You can sign up again at any time." />;
	}

	const subscriberId = expired !== "1" && typeof t === "string" ? await getSubscriberId(t).catch(() => undefined) : null;
	if (subscriberId === undefined) {
		return <PageHeader title="We couldn’t check this link" intro="Please try again in a few minutes." />;
	}
	if (!subscriberId || typeof t !== "string") {
		return <PageHeader title="This link has expired or is invalid" intro="Use the unsubscribe link in your latest job alert email." />;
	}

	return (
		<PageHeader title="Unsubscribe from all job alerts?" intro="This will stop all job alert emails. You can sign up again at any time.">
			<form method="post" action="/api/alerts/unsubscribe">
				<input type="hidden" name="t" value={t} />
				<button type="submit" className={buttonVariants()}>
					Unsubscribe from everything
				</button>
			</form>
		</PageHeader>
	);
}
