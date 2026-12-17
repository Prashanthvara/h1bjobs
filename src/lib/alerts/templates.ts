import { subjectFor } from "@/lib/alerts/digest";
import type { Digest, DigestJob, EmailMessage } from "@/lib/alerts/types";
import { safeHref } from "@/lib/safeHref";

export const FROM = { address: "alerts@h1bcapexemptjobs.com", name: "H1B Cap-Exempt Jobs" };
export const POSTAL_ADDRESS = "70 N Gould St, Sheridan, WY 82801";

export function escapeHtml(s: string): string {
	return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

const font = "font-family:Outfit,system-ui,-apple-system,'Segoe UI',sans-serif";
const divider = "border-top:1px solid #ececf0";
const linkStyle = "color:#4338CA;font-weight:600;text-decoration:underline";

function displayLabel(label: string): string {
	return label === "jobs" ? "all jobs" : label;
}

function joinLabels(labels: string[]): string {
	const items = labels.map(displayLabel);
	if (items.length < 2) return items.join("");
	return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function link(url: string, label: string, style = linkStyle): string {
	return `<a href="${escapeHtml(url)}" style="${style}">${escapeHtml(label)}</a>`;
}

function layout(heading: string, rows: string, footer = ""): string {
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#ffffff;color:#0A0A0A;${font}">
	<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
	<tr><td align="center" style="padding:28px 20px">
		<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;text-align:left;${font}">
			<tr><td>
				<table role="presentation" cellpadding="0" cellspacing="0" border="0">
					<tr>
						<td width="32" height="32" align="center" bgcolor="#4338CA" style="border-radius:7px;color:#ffffff;font-size:18px;font-weight:700">H</td>
						<td style="padding-left:10px;font-size:17px;font-weight:700">${FROM.name}</td>
					</tr>
				</table>
			</td></tr>
			<tr><td style="padding:26px 0 18px"><h1 style="margin:0;font-size:26px;line-height:1.25">${escapeHtml(heading)}</h1></td></tr>
			${rows}
			<tr><td style="${divider};padding-top:18px;font-size:13px;line-height:1.6;color:#52525b">
				${footer}${POSTAL_ADDRESS}
			</td></tr>
		</table>
	</td></tr>
	</table>
</body>
</html>`;
}

export function confirmationEmail({ to, label, confirmUrl }: {
	to: string;
	label: string;
	confirmUrl: string;
}): EmailMessage {
	const subject = `Confirm your alerts for ${displayLabel(label)}`;
	const button = "Confirm my alert";
	const note = "This link works for 7 days. If you didn't ask for this, ignore it.";
	const buttonStyle = "display:inline-block;background:#4338CA;color:#ffffff;padding:14px 22px;border-radius:8px;font-weight:600;text-decoration:none";
	const rows = `<tr><td>${link(confirmUrl, button, buttonStyle)}</td></tr>
		<tr><td style="padding:20px 0 26px;font-size:15px;line-height:1.6">${note}</td></tr>`;
	return {
		to, subject,
		html: layout(subject, rows),
		text: [subject, `${button}: ${confirmUrl}`, note, POSTAL_ADDRESS].join("\n\n"),
	};
}

function jobRow(job: DigestJob) {
	const title = job.job_title || "Job title not listed";
	const href = safeHref(job.url);
	const url = /^https?:\/\//i.test(href) ? href : "";
	const details = [job.org || "Employer not listed", ...(job.location ?? [])].filter(Boolean).join(" · ");
	return {
		html: `<tr><td style="${divider};padding:15px 0;line-height:1.5">
			<div style="font-size:17px;font-weight:600">${url ? link(url, title) : escapeHtml(title)}</div>
			<div style="font-size:15px;color:#52525b">${escapeHtml(details)}</div>
		</td></tr>`,
		text: [title, details, url].filter(Boolean).join("\n"),
	};
}

export function digestEmail({
	to, digest, since, labels, manageUrl, unsubscribePageUrl, oneClickUrl, replyTo,
}: {
	to: string;
	digest: Digest;
	since: "Monday" | "Thursday";
	labels: string[];
	manageUrl: string;
	unsubscribePageUrl: string;
	oneClickUrl: string;
	replyTo?: string;
}): EmailMessage {
	const heading = `${digest.total} new ${labels.length === 1 ? labels[0] : "jobs"} since ${since}`;
	const rows: string[] = [];
	const text = [heading];
	for (const section of digest.sections) {
		const title = `${displayLabel(section.label)} (${section.total})`;
		rows.push(`<tr><td style="padding:10px 0"><h2 style="margin:0;font-size:18px">${escapeHtml(title)}</h2></td></tr>`);
		text.push(title);
		for (const job of section.jobs) {
			const row = jobRow(job);
			rows.push(row.html);
			text.push(row.text);
		}
		const browse = `Browse all ${section.label}`;
		rows.push(`<tr><td style="${divider};padding:14px 0 28px;font-size:15px">${link(section.pageUrl, browse)}</td></tr>`);
		text.push(`${browse}: ${section.pageUrl}`);
	}

	const reason = `You get this because you asked for alerts for ${joinLabels(labels)} on h1bcapexemptjobs.com. Sent Mondays and Thursdays, only when there's something new.`;
	const footer = `<p style="margin:0 0 10px">${escapeHtml(reason)}</p>
		<p style="margin:0 0 10px">${link(manageUrl, "Manage alerts")} · ${link(unsubscribePageUrl, "Unsubscribe")}</p>`;
	text.push(reason, `Manage alerts: ${manageUrl}\nUnsubscribe: ${unsubscribePageUrl}`, POSTAL_ADDRESS);
	return {
		to,
		subject: subjectFor(digest),
		html: layout(heading, rows.join("\n"), footer),
		text: text.join("\n\n"),
		headers: {
			"List-Unsubscribe": `<${oneClickUrl}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
			...(replyTo ? { "Reply-To": replyTo } : {}),
		},
	};
}

export function founderEmail({ to, subject, lines }: { to: string; subject: string; lines: string[] }): EmailMessage {
	const rows = `<tr><td style="padding-bottom:24px;line-height:1.6">${lines.map(escapeHtml).join("<br>")}</td></tr>`;
	return {
		to, subject,
		html: layout(subject, rows),
		text: `${lines.join("\n")}\n\n${POSTAL_ADDRESS}`,
	};
}
