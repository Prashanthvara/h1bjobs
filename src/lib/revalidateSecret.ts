/**
 * The header is preferred because query strings end up in logs. Once every caller sends the header,
 * drop the ?secret= fallback.
 */
export function extractSecret(headers: Headers, querySecret: string | null): string {
	const authorization = headers.get("authorization") ?? "";
	const match = authorization.match(/^Bearer\s+(.+)$/i);
	if (match) {
		return match[1].trim();
	}
	return querySecret ?? "";
}
