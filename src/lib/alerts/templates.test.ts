import { expect, test } from "vitest";
import { confirmationEmail, digestEmail, escapeHtml, founderEmail, FROM, POSTAL_ADDRESS } from "@/lib/alerts/templates";
import type { Digest, DigestJob } from "@/lib/alerts/types";

const site = "https://h1bcapexemptjobs.com";
const to = "visitor@example.org";
const label = "research jobs";
const pageUrl = site + "/jobs/research";
const manageUrl = site + "/alerts/manage?t=m.token";
const unsubscribePageUrl = site + "/alerts/unsubscribe?t=u.token";
const oneClickUrl = site + "/api/alerts/unsubscribe?t=u.token";
const date = new Date("2026-12-21T11:00:00Z");
// "H-1B" is wrapped to stay on one line. Ignore that when checking copy.
const plain = (html: string) => html.replaceAll('<span style="white-space:nowrap">H-1B</span>', "H-1B");
const options = { to, date, since: "Monday" as const, labels: [label], manageUrl, unsubscribePageUrl, oneClickUrl };

function digest(fields: Partial<DigestJob> = {}): Digest {
	const job: DigestJob = {
		job_id: "1", job_title: "Analyst", org: "JHU", location: ["Baltimore, MD"], department: "Research",
		first_seen_at: "2026-12-15T11:00:00Z", url: "https://example.org/apply?a=1&b=2", ...fields,
	};
	return { total: 1, shown: 1, sections: [{ label, pageUrl, total: 1, jobs: [job] }] };
}

test("digest html escapes scraped text", () => {
	expect(escapeHtml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&#39;");
	const data = digest({ job_title: "<img src=x>", org: "A & B", location: ["<city>"] });
	const { html, text } = digestEmail({ ...options, digest: data });
	expect(html).toContain("&lt;img src=x&gt;");
	expect(html).toContain("A &amp; B");
	expect(html).toContain("&lt;city&gt;");
	expect(html).not.toContain("<img src=x>");
	expect(html).toContain('href="https://example.org/apply?a=1&amp;b=2"');
	expect(text).toContain("<img src=x>");
	expect(text).toContain("https://example.org/apply?a=1&b=2");
});

test("digest carries the approved copy, links and RFC 8058 headers", () => {
	expect(FROM).toEqual({ name: "H1B Cap-Exempt Jobs", address: "alerts@h1bcapexemptjobs.com" });
	expect(POSTAL_ADDRESS).toBe("70 N Gould St, Sheridan, WY 82801");
	const data = digest({ h1b_approvals: 1293, job_posting_date: "2026-12-18" });
	data.total = data.sections[0].total = 88;
	const message = digestEmail({ ...options, digest: data });
	expect(message.to).toBe(to);
	expect(message.subject).toBe("JHU is hiring: Analyst + 87 more");
	expect(message.headers).toEqual({
		"List-Unsubscribe": `<${oneClickUrl}>`,
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	});
	for (const body of [message.html, message.text]) {
		for (const copy of [
			"h1bcapexemptjobs.com", "88 new research jobs", "December 21, 2026",
			"Jobs at universities, hospitals and research institutes that can sponsor an H-1B any time of year, with no lottery.",
			"1,293 H-1B approvals", "Posted Dec 18", "Baltimore, MD", "Browse research jobs", "Showing 1 of 88",
			"Why these employers?", "Approval counts cover the whole employer in its latest reported year.",
			"Not the right jobs?", "Change your alert", "Found a job?", "Stop these emails",
			"signed up for research job alerts on h1bcapexemptjobs.com. Sent Mondays and Thursdays, only when we find new matches.",
			"Unsubscribe", POSTAL_ADDRESS, manageUrl, unsubscribePageUrl, pageUrl + "?source=job-alert",
		]) expect(plain(body)).toContain(body === message.html ? escapeHtml(copy) : copy);
		expect(body).not.toContain(oneClickUrl);
		expect(body).not.toMatch(/will sponsor/i);
	}
	expect(message.html).not.toContain("<img");
	expect(message.html).toContain(`href="${site}"`);
	expect(message.html).toContain('aria-label="View Analyst"');
});

test("the reply address appears only when set", () => {
	const replyTo = "help@example.org";
	const withReply = digestEmail({ ...options, digest: digest(), replyTo });
	expect(withReply.headers?.["Reply-To"]).toBe(replyTo);
	expect(withReply.html).toContain(replyTo);
	expect(withReply.text).toContain(replyTo);
	expect(digestEmail({ ...options, digest: digest() }).text).not.toContain("Reply to this email");
});

test("missing facts are left out, and dates keep their calendar day", () => {
	const text = (fields: Partial<DigestJob>) => digestEmail({ ...options, digest: digest(fields) }).text;
	expect(text({ h1b_approvals: 1, job_posting_date: "2026-12-01" })).toContain("1 H-1B approval · Posted Dec 1\n");
	for (const h1b_approvals of [0, null, undefined]) expect(text({ h1b_approvals })).not.toContain("H-1B approval ");
	for (const job_posting_date of ["soon", "2026-13-45", null, undefined]) {
		const body = text({ h1b_approvals: 5, job_posting_date });
		expect(body).toContain("5 H-1B approvals\n");
		expect(body).not.toMatch(/Posted|Invalid/);
	}
	expect(text({})).not.toContain("Showing");
});

test("several alerts get their own headings, counts and browse links", () => {
	const data = digest({ org: "Yale University" });
	const second = digest({ job_id: "2", org: "Duke University" }).sections[0];
	const other = digest({ job_id: "3", org: "OSU" }).sections[0];
	const ohio = site + "/jobs/in/ohio";
	data.sections.push(
		{ ...second, label: "jobs in Ohio", pageUrl: ohio, total: 10 },
		{ ...other, label: "Other new jobs", pageUrl: site + "/", total: 2 },
	);
	const message = digestEmail({ ...options, labels: [label, "jobs in Ohio", "jobs"], digest: { ...data, total: 13, shown: 3 } });
	expect(message.html).toContain("Also new: Duke University and OSU.");
	for (const body of [message.html, message.text]) {
		for (const copy of [
			"13 new jobs", "Research jobs", "Jobs in Ohio", "Showing 1 of 10", "Other new jobs", "Showing 1 of 2",
			"Browse research jobs", "Browse jobs in Ohio", "Browse all jobs", ohio, "Change your alerts",
			"signed up for alerts for research jobs, jobs in Ohio and all jobs on",
		]) expect(body).toContain(copy);
		expect(body).not.toContain("Browse Other new jobs");
		expect(body).not.toContain("Showing 1 of 1<");
	}
});

test("a page link that already has a query keeps it", () => {
	const data = digest();
	data.sections[0] = { ...data.sections[0], label: "research jobs in Florida", pageUrl: pageUrl + "?state=FL" };
	const { text } = digestEmail({ ...options, labels: ["research jobs in Florida"], digest: data });
	expect(text).toContain(`Browse research jobs in Florida: ${pageUrl}?state=FL&source=job-alert`);
	expect(text).toContain("signed up for alerts for research jobs in Florida on");
});

test("styles cover dark mode, phones and classic Outlook", () => {
	const { html } = digestEmail({ ...options, digest: digest() });
	expect(html).toContain('<meta name="color-scheme" content="light dark">');
	expect(html).toContain("@media (prefers-color-scheme:dark)");
	expect(html).toContain("@media only screen and (max-width:480px)");
	expect(html).toContain("<!--[if mso]>");
	expect(html).toContain("mso-padding-alt");
	expect(html).not.toMatch(/@import|<link\b|<script/);
});

test("every email uses the website's font, sizes and weights", () => {
	const data = digest({ h1b_approvals: 5, job_posting_date: "2026-12-18" });
	data.sections.push({ ...data.sections[0], label: "jobs in Ohio" });
	for (const { html } of [
		digestEmail({ ...options, digest: data }),
		confirmationEmail({ to, label, confirmUrl: site }),
		founderEmail({ to, subject: "Watchdog", lines: ["Run failed"] }),
	]) {
		expect(html).toContain(`url(${site}/fonts/outfit-latin.woff2)`);
		const body = html.slice(html.indexOf("<table"));
		const values = (property: string) => new Set([...body.matchAll(new RegExp(`${property}:([^;"]+)`, "g"))].map(match => match[1]));
		expect([...values("font-family")]).toEqual(["Outfit,'Avenir Next',Arial,sans-serif"]);
		for (const size of values("font-size")) expect(["0", "14px", "16px", "18px", "20px", "36px"]).toContain(size);
		for (const weight of values("font-weight")) expect(["400", "600", "700"]).toContain(weight);
		expect(body).not.toContain("italic");
		// Some mail apps do not pass a font down into nested tables, so each size must bring its own.
		for (const [style] of body.matchAll(/style="[^"]*font-size:[1-9][^"]*"/g)) expect(style).toContain("font-family");
	}
});

test("a full digest stays under Gmail's clipping limit", () => {
	const data = digest({ job_title: "Long title ".repeat(12), h1b_approvals: 500, job_posting_date: "2026-12-18" });
	data.sections[0].jobs = Array.from({ length: 10 }, () => data.sections[0].jobs[0]);
	expect(Buffer.byteLength(digestEmail({ ...options, digest: data }).html)).toBeLessThan(60_000);
});

test("handles string location values alongside array location values", () => {
	const data = digest({ location: "Baltimore, MD" });
	const message = digestEmail({ ...options, digest: data });
	expect(message.html).toContain("Baltimore, MD");
	expect(message.text).toContain("JHU · Baltimore, MD");
});

test("job titles are only linked for absolute http(s) urls", () => {
	for (const url of ["/relative/path", "ftp://example.org/job", null]) {
		const { html, text } = digestEmail({ ...options, digest: digest({ url }) });
		expect(html).toContain("Analyst");
		expect(html).not.toContain(">View</a>");
		expect(html).not.toContain('href="/relative/path"');
		expect(html).not.toContain("ftp://");
		expect(text).not.toContain("ftp://");
		expect(html).not.toContain('href="/relative');
	}
});

test("the all-jobs alert reads naturally", () => {
	const message = confirmationEmail({ to, label: "jobs", confirmUrl: site + "/alerts/confirm?t=t" });
	expect(message.subject).toBe("Confirm your alerts for all jobs");
	const digestMessage = digestEmail({ ...options, labels: ["jobs"], digest: digest() });
	expect(digestMessage.text).toContain("signed up for alerts for all jobs on");
});

test("digest never contains sponsor or visa badge copy", () => {
	const { html, text } = digestEmail({ ...options, digest: digest() });
	expect(html + text).not.toMatch(/sponsored|mercor|visa mentioned/i);
});

test("confirmation email has one confirm link, says who it is from, and has no visitor text", () => {
	const confirmUrl = site + "/alerts/confirm?t=token";
	const message = confirmationEmail({ to, label, confirmUrl });
	expect(message.to).toBe(to);
	expect(message.subject).toBe("Confirm your alerts for research jobs");
	expect(message.html.match(/<a\b/g)).toHaveLength(2);
	expect(message.html).toContain(`href="${site}"`);
	expect(message.html).toContain("Confirm and we&#39;ll send new cap-exempt jobs on Mondays and Thursdays.");
	expect(message.html).toContain(`href="${confirmUrl}"`);
	for (const body of [message.html, message.text]) {
		expect(body.split(confirmUrl)).toHaveLength(2);
		expect(body).toContain("Confirm my alert");
		expect(body).toContain("7 days");
		const copy = body === message.html ? escapeHtml : (text: string) => text;
		expect(body).toContain(copy("If you didn't ask for this, ignore it"));
		expect(plain(body)).toContain("We find jobs at universities, hospitals and research institutes that can sponsor an H-1B any time of year, with no lottery.");
		expect(body).toContain(copy("We'll email you on Mondays and Thursdays, only when we find new matches."));
		expect(body).not.toContain(to);
		expect(body).toContain(POSTAL_ADDRESS);
	}
});

test("job links go through safeHref and drop javascript: urls", () => {
	for (const url of ["javascript:alert(1)", "java\tscript:alert(1)", "//example.org/bad"]) {
		const { html, text } = digestEmail({ ...options, digest: digest({ url }) });
		expect(html + text).not.toContain(url);
		expect(html).not.toContain('href=""');
		expect(html).toContain("Analyst");
		expect(text).toContain("Analyst");
	}
});

test("founder email escapes lines and includes the postal address in both versions", () => {
	const message = founderEmail({ to, subject: "Watchdog", lines: ["Run failed", "Count < 5"] });
	expect(message).toMatchObject({ to, subject: "Watchdog" });
	expect(message.text).toContain("Run failed\nCount < 5");
	expect(message.html).toContain("Count &lt; 5");
	expect(message.html).toContain(POSTAL_ADDRESS);
	expect(message.text).toContain(POSTAL_ADDRESS);
});
