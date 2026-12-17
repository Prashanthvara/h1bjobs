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
const options = { to, since: "Monday" as const, labels: [label], manageUrl, unsubscribePageUrl, oneClickUrl };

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

test("digest has postal address, manage and unsubscribe links, and RFC 8058 headers", () => {
	expect(FROM).toEqual({ name: "H1B Cap-Exempt Jobs", address: "alerts@h1bcapexemptjobs.com" });
	expect(POSTAL_ADDRESS).toBe("70 N Gould St, Sheridan, WY 82801");
	const message = digestEmail({ ...options, digest: digest() });
	expect(message.to).toBe(to);
	expect(message.subject).toBe("Analyst at JHU");
	expect(message.headers).toEqual({
		"List-Unsubscribe": `<${oneClickUrl}>`,
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	});
	const replyTo = "help@example.org";
	expect(digestEmail({ ...options, digest: digest(), replyTo }).headers?.["Reply-To"]).toBe(replyTo);
	for (const body of [message.html, message.text]) {
		expect(body).toContain("1 new research jobs since Monday");
		expect(body).toContain("Baltimore, MD");
		expect(body).toContain("Browse all research jobs");
		expect(body).toContain(pageUrl);
		expect(body).toContain("Manage alerts");
		expect(body).toContain(manageUrl);
		expect(body).toContain("Unsubscribe");
		expect(body).toContain(unsubscribePageUrl);
		expect(body).not.toContain(oneClickUrl);
		expect(body).toContain(POSTAL_ADDRESS);
	}
	expect(message.text).toContain("You get this because you asked for alerts for research jobs on h1bcapexemptjobs.com. Sent Mondays and Thursdays, only when there's something new.");
	expect(message.html).toContain(`href="${manageUrl}"`);
	expect(message.html).toContain(`href="${unsubscribePageUrl}"`);
	expect(message.html).toContain(`href="${pageUrl}"`);
});

test("multiple alerts use the full total, a generic heading and a browse link per section", () => {
	const data = digest();
	const second = digest({ job_id: "2", location: ["Dover, OH"] }).sections[0];
	const ohio = site + "/jobs/in/ohio";
	data.sections.push({ ...second, label: "jobs in Ohio", pageUrl: ohio, total: 12 });
	const message = digestEmail({
		...options, labels: [label, "jobs in Ohio"], since: "Thursday", digest: { ...data, total: 13, shown: 2 },
	});
	for (const body of [message.html, message.text]) {
		expect(body).toContain("13 new jobs since Thursday");
		expect(body).toContain("Browse all research jobs");
		expect(body).toContain("Browse all jobs in Ohio");
		expect(body).toContain(ohio);
		expect(body).toContain("jobs in Ohio (12)");
		expect(body).toContain("alerts for research jobs and jobs in Ohio on");
	}
});

test("job titles are only linked for absolute http(s) urls", () => {
	for (const url of ["/relative/path", "ftp://example.org/job", null]) {
		const { html, text } = digestEmail({ ...options, digest: digest({ url }) });
		expect(html).toContain("Analyst");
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
	expect(digestMessage.text).toContain("asked for alerts for all jobs on");
});

test("digest never contains sponsor or visa badge copy", () => {
	const { html, text } = digestEmail({ ...options, digest: digest() });
	expect(html + text).not.toMatch(/sponsored|mercor|visa mentioned/i);
});

test("confirmation email has one confirm link, 7-day note, no visitor text", () => {
	const confirmUrl = site + "/alerts/confirm?t=token";
	const message = confirmationEmail({ to, label, confirmUrl });
	expect(message.to).toBe(to);
	expect(message.subject).toBe("Confirm your alerts for research jobs");
	expect(message.html.match(/<a\b/g)).toHaveLength(1);
	expect(message.html).toContain(`href="${confirmUrl}"`);
	for (const body of [message.html, message.text]) {
		expect(body.split(confirmUrl)).toHaveLength(2);
		expect(body).toContain("Confirm my alert");
		expect(body).toContain("7 days");
		expect(body).toContain("If you didn't ask for this, ignore it");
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
