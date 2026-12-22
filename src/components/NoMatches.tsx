/** Takes the place of a list when the filters leave nothing in it. */
export function NoMatches({ subject }: { subject: string }) {
	return (
		<p className="rounded-card border px-5 py-12 text-center text-base text-ink-muted">
			No {subject} match. Try a broader search or clear your filters.
		</p>
	);
}
