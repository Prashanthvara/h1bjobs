import { actionableUrl, countPhrase, meaningfulTitle, preheaderFor, subjectFor } from "@/lib/alerts/digest";
import type { Digest, DigestJob, DigestSection, EmailMessage } from "@/lib/alerts/types";
import { normalizeJobLocations } from "@/lib/jobFilterUtils";

export const FROM = { address: "alerts@h1bcapexemptjobs.com", name: "H1B Cap-Exempt Jobs" };
export const POSTAL_ADDRESS = "70 N Gould St, Sheridan, WY 82801";

const DOMAIN = "h1bcapexemptjobs.com";
const EMPLOYERS = "at universities, hospitals and research institutes that can sponsor an H-1B any time of year, with no lottery.";
const WHY_TITLE = "Why these employers?";
const WHY = "The yearly H-1B cap doesn't apply to them, so they can file for you in any month. Approval counts cover the whole employer in its latest reported year. Sponsorship is still decided job by job, so check the posting or ask early.";

export function escapeHtml(s: string): string {
	return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/** Our own copy, with "H-1B" kept on one line. */
function copyHtml(s: string): string {
	return escapeHtml(s).replaceAll("H-1B", '<span style="white-space:nowrap">H-1B</span>');
}

// Inline styles hold the whole light design, because some mail apps drop <style>.
// The class names exist only so the dark and phone rules below can override them.
// Outfit is the website's font. Gmail cannot load it, so it shows the closest font on the device.
const FONT = "font-family:Outfit,'Avenir Next',Arial,sans-serif";
const type = (size: number, line: number, weight: number, spacing = "normal") =>
	`${FONT};font-size:${size}px;line-height:${line}px;font-weight:${weight};letter-spacing:${spacing}`;
// The website's sizes and weights. Use only these, so every email stays consistent.
const HEADLINE = type(36, 42, 700, "-0.025em");
const HEADING = type(20, 28, 700, "-0.025em");
const JOB_TITLE = type(18, 25, 600);
const LEAD = type(16, 25, 400);
const BODY = type(14, 22, 400);
const BODY_STRONG = type(14, 22, 600);
const BUTTON = type(16, 22, 700);
const INK = "color:#0A0A0A";
const MUTED = "color:#52525B";
const ACCENT = "color:#4338CA";
const HAIRLINE = "border-top:1px solid #E4E4E7";
const RULE = "border-top:2px solid #4338CA";
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

// Separate blocks: a mail app that rejects one can still use the others.
// Classic Outlook falls back to Times New Roman when it meets a web font, so it is told to use Arial.
const HEAD_STYLES = `<!--[if !mso]><!--><style>
@font-face{font-family:Outfit;font-style:normal;font-weight:100 900;src:url(https://${DOMAIN}/fonts/outfit-latin.woff2) format("woff2")}
</style><!--<![endif]-->
<!--[if mso]><style>body,table,td,div,span,a,h1,h2{font-family:Arial,sans-serif!important}</style><![endif]-->
<style>
@media only screen and (max-width:480px){
.outer{padding:12px 10px!important}
.frame{padding:28px 22px 30px!important}
.headline{padding-top:40px!important}
.h1{font-size:30px!important;line-height:36px!important}
.dot{display:none!important}
.own-line{display:block!important}
.stack{display:block!important;width:auto!important;padding-left:0!important}
.showing{padding-top:12px!important}
}
</style>
<style>
@media (prefers-color-scheme:dark){
.bg{background-color:#111113!important}
.ink{color:#F4F4F5!important}
.muted{color:#B4B4BC!important}
.accent{color:#A5B4FC!important}
.frame{border-color:#77777F!important}
.pill{border-color:#F4F4F5!important}
.hairline{border-top-color:#2E2E33!important}
.rule{border-top-color:#A5B4FC!important}
.solid{background-color:#F4F4F5!important;border-color:#F4F4F5!important}
.solid-text{color:#0A0A0A!important}
}
</style>`;

function displayLabel(label: string): string {
	return label === "jobs" ? "all jobs" : label;
}

function browseLabel(label: string): string {
	return label === "Other new jobs" ? "Browse all jobs" : `Browse ${displayLabel(label)}`;
}

function sectionTitle(label: string): string {
	const display = displayLabel(label);
	return display.charAt(0).toUpperCase() + display.slice(1);
}

/** "research job alerts", or "alerts for jobs in Ohio and all jobs". */
function signedUpFor(labels: string[]): string {
	const field = labels.length === 1 ? labels[0].match(/^(.+) jobs$/)?.[1] : undefined;
	if (field) return `${field} job alerts`;
	const items = labels.map(displayLabel);
	const last = items.pop() ?? "new jobs";
	return `alerts for ${items.length ? `${items.join(", ")} and ${last}` : last}`;
}

function link(url: string, label: string, { style = `${ACCENT};text-decoration:underline`, className = "accent", name = "" } = {}): string {
	const aria = name ? ` aria-label="${escapeHtml(name)}"` : "";
	return `<a href="${escapeHtml(url)}" class="${className}"${aria} style="${style}">${escapeHtml(label)}</a>`;
}

/** Classic Outlook ignores padding on links, so there the cell carries it (mso-padding-alt). */
function button(url: string, label: string, solid = false): string {
	const cell = solid ? "background-color:#0A0A0A;" : "";
	const style = `display:inline-block;padding:14px 30px;${BUTTON};text-decoration:none;color:${solid ? "#FFFFFF" : "#0A0A0A"}`;
	return `<table ${TABLE} style="border-collapse:separate"><tr><td align="center"${solid ? ' bgcolor="#0A0A0A"' : ""} class="${solid ? "solid" : "pill"}" style="${cell}border:1px solid #0A0A0A;border-radius:33px;mso-padding-alt:14px 30px">${link(url, label, { style, className: solid ? "solid-text" : "ink" })}</td></tr></table>`;
}

function row(content: string, style: string, className = "ink"): string {
	return `<tr><td class="${className}" style="${INK};${style}">${content}</td></tr>`;
}

function ruleRow(top: number): string {
	return `<tr><td style="padding-top:${top}px"><table ${TABLE} width="100%"><tr><td class="rule" style="${RULE};font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>`;
}

function preheaderHtml(preheader: string): string {
	if (!preheader) return "";
	// The invisible characters stop the inbox preview from running on into the email body.
	return `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${escapeHtml(preheader)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>`;
}

function layout(heading: string, rows: string, preheader = ""): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<meta name="x-apple-disable-message-reformatting">
<title>${escapeHtml(heading)}</title>
${HEAD_STYLES}
</head>
<body class="bg" style="margin:0;padding:0;background-color:#FFFFFF;${FONT}">
${preheaderHtml(preheader)}
<table ${TABLE} width="100%" class="bg" style="background-color:#FFFFFF">
<tr><td align="center" class="outer" style="padding:32px 16px">
<!--[if mso]><table ${TABLE} width="640"><tr><td><![endif]-->
<table ${TABLE} width="100%" style="max-width:640px;border-collapse:separate;text-align:left;${FONT}">
<tr><td class="frame" style="border:1px solid #0A0A0A;border-radius:15px;padding:36px 40px 40px">
<table ${TABLE} width="100%" style="${FONT}">
${row(`<div style="${HEADING}">${FROM.name}</div><div style="${BODY};padding-top:2px">${link(`https://${DOMAIN}`, DOMAIN, { style: `${MUTED};text-decoration:underline`, className: "muted" })}</div>`, "text-align:center", "ink")}
${row(`<h1 class="h1" style="margin:0;${HEADLINE};overflow-wrap:anywhere">${escapeHtml(heading)}</h1>`, "padding-top:52px", "ink headline")}
${rows}
</table>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

const addressStyle = `${MUTED};${BODY}`;

export function confirmationEmail({ to, label, confirmUrl }: {
	to: string;
	label: string;
	confirmUrl: string;
}): EmailMessage {
	const subject = `Confirm your alerts for ${displayLabel(label)}`;
	const what = `We find jobs ${EMPLOYERS}`;
	const when = "We'll email you on Mondays and Thursdays, only when we find new matches.";
	const action = "Confirm my alert";
	const note = "This link works for 7 days. If you didn't ask for this, ignore it.";
	const rows = [
		row(copyHtml(what), `padding-top:16px;${LEAD}`),
		row(escapeHtml(when), `padding-top:18px;${LEAD}`),
		`<tr><td style="padding-top:28px">${button(confirmUrl, action, true)}</td></tr>`,
		ruleRow(44),
		row(escapeHtml(note), `padding-top:24px;${BODY}`),
		row(POSTAL_ADDRESS, `padding-top:12px;${addressStyle}`, "muted"),
	].join("\n");
	return {
		to, subject,
		html: layout(subject, rows, "Confirm and we'll send new cap-exempt jobs on Mondays and Thursdays."),
		text: [`${FROM.name}\n${DOMAIN}`, subject, what, when, `${action}: ${confirmUrl}`, note, POSTAL_ADDRESS].join("\n\n"),
	};
}

// UTC keeps a plain calendar date on its own day, whatever the server's time zone.
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

function approvalsText(count: number | null | undefined): string {
	if (!count || count < 0) return "";
	return `${count.toLocaleString("en-US")} H-1B ${count === 1 ? "approval" : "approvals"}`;
}

function postedText(day: string | null | undefined): string {
	const date = new Date(day ?? NaN);
	return Number.isNaN(date.getTime()) ? "" : `Posted ${shortDate.format(date)}`;
}

function jobRow(job: DigestJob, first: boolean) {
	const title = meaningfulTitle(job.job_title) || "Job title not listed";
	const url = actionableUrl(job.url);
	const org = job.org?.replace(/\s+/g, " ").trim() || "Employer not listed";
	const location = normalizeJobLocations(job.location).join(" · ");
	const approvals = approvalsText(job.h1b_approvals);
	const posted = postedText(job.job_posting_date);

	const titleHtml = url ? link(url, title, { style: `${INK};text-decoration:none`, className: "ink" }) : escapeHtml(title);
	// On phones the dot disappears and the location takes its own line.
	const where = location ? `<span class="dot"> · </span><span class="own-line">${escapeHtml(location)}</span>` : "";
	const facts = [approvals && `<span class="ink" style="${INK}">${approvals}</span>`, posted].filter(Boolean).join(" · ");
	const view = url ? link(url, "View", { name: `View ${title}` }) : "";
	const line = first ? "" : `${HAIRLINE};`;
	const lineClass = first ? "" : ' class="hairline"';
	return {
		html: `<tr><td${lineClass} style="${line}padding:${first ? 24 : 20}px 0 20px"><table ${TABLE} width="100%"><tr>
<td class="ink" style="${INK};overflow-wrap:anywhere"><div style="${JOB_TITLE}">${titleHtml}</div><div class="muted" style="${MUTED};${BODY};padding-top:3px">${escapeHtml(org)}${where}</div>${facts ? `<div class="muted" style="${MUTED};${BODY}">${facts}</div>` : ""}</td>
<td width="56" align="right" valign="middle" style="${BODY};padding-left:16px">${view}</td>
</tr></table></td></tr>`,
		text: [
			title,
			[org, location].filter(Boolean).join(" · "),
			[approvals, posted].filter(Boolean).join(" · "),
			url,
		].filter(Boolean).join("\n"),
	};
}

function showingText(section: DigestSection): string {
	return section.total > section.jobs.length ? `Showing ${section.jobs.length} of ${section.total}` : "";
}

export function digestEmail({
	to, digest, date, labels, manageUrl, unsubscribePageUrl, oneClickUrl, replyTo,
}: {
	to: string;
	digest: Digest;
	date: Date;
	since?: "Monday" | "Thursday";
	labels: string[];
	manageUrl: string;
	unsubscribePageUrl: string;
	oneClickUrl: string;
	replyTo?: string;
}): EmailMessage {
	const single = digest.sections.length === 1;
	const heading = countPhrase(digest);
	const day = longDate.format(date);
	const intro = `Jobs ${EMPLOYERS}`;
	const rows = [
		row(day, `padding-top:14px;${BODY}`),
		row(copyHtml(intro), `padding:16px 0 22px;${LEAD}`),
		ruleRow(0),
	];
	const text = [`${FROM.name}\n${DOMAIN}`, `${heading}\n${day}`, intro];

	for (const section of digest.sections) {
		const showing = showingText(section);
		if (!single) {
			const title = sectionTitle(section.label);
			rows.push(`<tr><td style="padding-top:26px"><table ${TABLE} width="100%"><tr><td class="ink" style="${INK}"><h2 style="margin:0;${HEADING};overflow-wrap:anywhere">${escapeHtml(title)}</h2></td>${showing ? `<td align="right" valign="bottom" class="muted" style="${MUTED};${BODY};padding-left:16px;white-space:nowrap">${showing}</td>` : ""}</tr></table></td></tr>`);
			text.push([title, showing].filter(Boolean).join("\n"));
		}
		section.jobs.forEach((job, index) => {
			const item = jobRow(job, index === 0);
			rows.push(item.html);
			text.push(item.text);
		});

		const browse = browseLabel(section.label);
		const browseUrl = section.pageUrl + (section.pageUrl.includes("?") ? "&" : "?") + "source=job-alert";
		const beside = single && showing
			? `<td class="stack showing muted" valign="middle" style="${MUTED};${BODY};padding-left:20px">${showing}</td>`
			: "";
		rows.push(`<tr><td style="padding-top:16px"><table ${TABLE}><tr><td class="stack">${button(browseUrl, browse)}</td>${beside}</tr></table></td></tr>`, ruleRow(40));
		if (single && showing) text.push(showing);
		text.push(`${browse}: ${browseUrl}`);
	}

	const change = labels.length > 1 ? "Change your alerts" : "Change your alert";
	const reason = `You're getting this because you signed up for ${signedUpFor(labels)} on ${DOMAIN}. Sent Mondays and Thursdays, only when we find new matches.`;
	const replyLine = replyTo ? `Questions? Reply to this email (${replyTo}).` : "";
	rows.push(
		row(`<div style="${BODY_STRONG}">${WHY_TITLE}</div><div style="${BODY};padding-top:4px">${copyHtml(WHY)}</div>`, "padding:27px 0 26px"),
		row(`Not the right jobs? ${link(manageUrl, change)}<div style="${BODY};padding-top:5px">Found a job? ${link(unsubscribePageUrl, "Stop these emails")}</div>`, `${HAIRLINE};padding:20px 0;${BODY}`, "ink hairline"),
		row(
			[reason, replyLine].filter(Boolean).map(escapeHtml).join("<br>")
			+ `<div style="${BODY};padding-top:10px">${POSTAL_ADDRESS}<span class="dot"> · </span><span class="own-line">${link(unsubscribePageUrl, "Unsubscribe", { style: `${INK};text-decoration:underline`, className: "ink" })}</span></div>`,
			`${HAIRLINE};padding-top:23px;overflow-wrap:anywhere;${addressStyle}`, "muted hairline",
		),
	);
	text.push(`${WHY_TITLE}\n${WHY}`, `Not the right jobs? ${change}: ${manageUrl}\nFound a job? Stop these emails: ${unsubscribePageUrl}`, reason);
	if (replyLine) text.push(replyLine);
	text.push(`${POSTAL_ADDRESS}\nUnsubscribe: ${unsubscribePageUrl}`);

	return {
		to,
		subject: subjectFor(digest),
		html: layout(heading, rows.join("\n"), preheaderFor(digest)),
		text: text.join("\n\n"),
		headers: {
			"List-Unsubscribe": `<${oneClickUrl}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
			...(replyTo ? { "Reply-To": replyTo } : {}),
		},
	};
}

export function founderEmail({ to, subject, lines }: { to: string; subject: string; lines: string[] }): EmailMessage {
	const rows = [
		row(lines.map(escapeHtml).join("<br>"), `padding-top:16px;${LEAD}`),
		row(POSTAL_ADDRESS, `padding-top:28px;${addressStyle}`, "muted"),
	].join("\n");
	return {
		to, subject,
		html: layout(subject, rows),
		text: `${lines.join("\n")}\n\n${POSTAL_ADDRESS}`,
	};
}
