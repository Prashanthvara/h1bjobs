export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ConfirmPage({ searchParams }: { searchParams: SearchParams }) {
	const { t, done, expired, error } = await searchParams;
	if (error === "1") {
		return (
			<>
				<h1>Something went wrong</h1>
				<p>Something went wrong, please try again.</p>
			</>
		);
	}
	if (expired !== "1" && typeof done === "string" && done) {
		return (
			<>
				<h1>Alert confirmed</h1>
				<p className="break-words">We’ll email you about {done} on Mondays and Thursdays, only when there’s something new.</p>
			</>
		);
	}

	// Only the POST can check whether a well-formed, single-use token is still valid.
	if (expired === "1" || typeof t !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(t)) {
		return (
			<>
				<h1>This link has expired or was already used</h1>
				<p>Confirmation links work for 7 days. If you haven’t confirmed your alert, sign up again for a new link.</p>
			</>
		);
	}

	return (
		<>
			<h1>Confirm your job alert</h1>
			<p>Get matching jobs by email on Mondays and Thursdays, only when there’s something new.</p>
			<form method="post" action="/api/alerts/confirm">
				<input type="hidden" name="t" value={t} />
				<button type="submit" className="min-h-11 w-full cursor-pointer rounded-lg bg-indigo-700 px-5 py-3 font-semibold text-white hover:bg-indigo-800">
					Confirm my alert
				</button>
			</form>
			<p className="text-sm">If you didn’t ask for this alert, you can close this page.</p>
		</>
	);
}
