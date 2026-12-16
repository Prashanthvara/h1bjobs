/**
 * Dates are "YYYY-MM-DD" strings, like job_posting_date, so they compare correctly as text.
 * Pacific is the last mainland US zone to change day, so US visitors don't lose "New" labels mid-afternoon.
 */
const pacificDate = new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Los_Angeles",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

/**
 * Cached pages must call this once on the server and pass the result to the browser. Calling it again
 * while the browser loads the page could give a later day, and React would redraw the page.
 */
export function getToday(now = new Date()): string {
	return pacificDate.format(now);
}

export function daysBefore(day: string, count: number): string {
	const date = new Date(`${day}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() - count);
	return date.toISOString().slice(0, 10);
}
