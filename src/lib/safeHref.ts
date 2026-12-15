/**
 * Returns the URL if it is safe to put in an href, otherwise "". URLs come from scraped data, and the
 * site's CSP would not stop a `javascript:` link.
 */
export function safeHref(url: string | null | undefined): string {
	if (!url) return "";

	const trimmed = url.trim();
	const normalized = trimmed
		// Browsers ignore these, so "java\tscript:" would run and "/\t/evil.com" would leave the site.
		.replace(/[\u0000-\u0020\u007f]/g, "")
		// Browsers treat \ as /, so "/\evil.com" also leaves the site.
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
