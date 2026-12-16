/** Does nothing: the request itself is the record. See src/lib/trackApply.ts. */
export function POST() {
	return new Response(null, { status: 204 });
}
