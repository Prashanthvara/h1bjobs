export function trackApply(page: string) {
	navigator.sendBeacon?.(`/api/apply-click/${page}`);
}
