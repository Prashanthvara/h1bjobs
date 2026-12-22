/**
 * Returns the URL if it is safe to put in an href, otherwise "". URLs come from scraped data, and the
 * site's CSP would not stop a `javascript:` link.
 */
export function safeHref(url: string | null | undefined): string {
	if (!url) return "";

	const trimmed = url.trim();
	const normalized = trimmed
		.replace(/[\u0000-\u0020\u007f]/g, "")
		.replace(/\\/g, "/")
		.toLowerCase();

	if (!normalized) return "";

	if (normalized.startsWith("//")) return "";

	if (normalized.startsWith("/")) return trimmed;

	if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
		return trimmed;
	}

	return "";
}
