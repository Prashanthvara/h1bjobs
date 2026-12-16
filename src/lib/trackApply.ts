/**
 * Counts an Apply click by requesting an address that names the page, which Cloudflare's traffic
 * analytics then counts. No cookies, and nothing about the visitor or the job is sent.
 */
export function trackApply(page: string) {
	navigator.sendBeacon?.(`/api/apply-click/${page}`);
}
