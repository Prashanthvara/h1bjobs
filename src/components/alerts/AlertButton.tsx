"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { Bell, X } from "lucide-react";
import { metricKindFor, sendAlertMetric } from "@/components/alerts/metrics";
import { TurnstileError, useTurnstile } from "@/components/alerts/useTurnstile";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { normalizeEmail, suggestEmail } from "@/lib/alerts/email";
import type { AlertAlternative, AlertResolution } from "@/lib/alerts/homeTarget";
import type { AlertTarget } from "@/lib/alerts/types";
import { cn } from "@/lib/utils";

export const RESEND_COOLDOWN_SECONDS = 60;

type AlertButtonProps = {
	pagePath?: string;
	accent: string;
	onClearFilters?: () => void;
} & (
	| { resolution: AlertResolution; kind?: never; value?: never; label?: never }
	| (AlertTarget & { resolution?: never })
);

type Status =
	| "idle"
	| "sending"
	| "done"
	| "invalid"
	| "stale"
	| "challenge"
	| "challenge_blocked"
	| "unavailable"
	| "accept_required"
	| "error";

// Red is not a text colour here, so the box marks an error.
const errorClass = "mt-2 rounded-control border border-red-300 bg-red-50 p-2.5 text-sm leading-5 text-ink";

export function targetHeading(target: AlertTarget): string {
	return target.kind === "all" ? "Get all new jobs" : `Get ${target.label}`;
}

function alternativeLabel(alternative: AlertAlternative): string {
	if (alternative.kind === "all") return "All new jobs";
	return alternative.label.charAt(0).toUpperCase() + alternative.label.slice(1);
}

export function isSchoolEmail(email: string): boolean {
	return /\.edu$/i.test(email.trim());
}

function normalizeResolution(props: AlertButtonProps): AlertResolution {
	if (props.resolution) return props.resolution;
	return {
		status: "exact",
		target: { kind: props.kind, value: props.value, label: props.label },
	};
}

function isNeutralAccent(accent: string): boolean {
	return accent.trim().toLowerCase() === "#0a0a0a";
}

function maskEmail(email: string): string {
	return email.trim().replace(/^(.).*@/, "$1•••@");
}

function targetKey(target: AlertTarget): string {
	return `${target.kind}:${target.value}`;
}

function resolutionKey(resolution: AlertResolution): string {
	if (resolution.status === "exact") return `exact:${targetKey(resolution.target)}:${resolution.noCurrentMatches ? "0" : "1"}`;
	if (resolution.status === "choose") {
		return `choose:${resolution.alternatives.map(targetKey).join("|")}:${resolution.unsupported.join("|")}:${resolution.dateRangeDropped ? "d" : ""}`;
	}
	return `unsupported:${resolution.unsupported.join("|")}`;
}

interface AlertFormProps {
	resolution: AlertResolution;
	accent: string;
	onClose: () => void;
	onClearFilters?: () => void;
}

export function AlertForm({ resolution, accent, onClose, onClearFilters }: AlertFormProps) {
	const [selected, setSelected] = useState<AlertTarget | null>(
		resolution.status === "exact" ? resolution.target : null
	);
	const [acceptedScopeChange, setAcceptedScopeChange] = useState(false);
	const [email, setEmail] = useState("");
	const [status, setStatus] = useState<Status>("idle");
	const [cooldown, setCooldown] = useState(0);
	const [announcement, setAnnouncement] = useState("");
	const [lastResolutionKey, setLastResolutionKey] = useState(() => resolutionKey(resolution));

	const currentResolutionKey = resolutionKey(resolution);
	if (currentResolutionKey !== lastResolutionKey) {
		setLastResolutionKey(currentResolutionKey);
		setSelected(resolution.status === "exact" ? resolution.target : null);
		setAcceptedScopeChange(false);
		setStatus("idle");
		setCooldown(0);
		setAnnouncement("");
	}

	const emailId = useId();
	const acceptId = useId();
	const input = useRef<HTMLInputElement>(null);
	const inFlight = useRef(false);
	const { container, getToken, reset } = useTurnstile();

	const suggestion = suggestEmail(email);
	const showSchoolHint = isSchoolEmail(email);
	const sending = status === "sending";
	const neutral = isNeutralAccent(accent);
	const requiresAcceptance = resolution.status === "choose" && Boolean(resolution.requiresAcceptance);
	// Primary buttons and links take the field colour. Neutral pages keep the shared ink styles.
	const accentFill = neutral ? undefined : { backgroundColor: accent };
	const linkStyle = neutral ? undefined : { color: accent };
	const linkClass = cn(
		buttonVariants({ variant: "text" }),
		"whitespace-normal px-0 text-left font-medium underline underline-offset-2"
	);

	useEffect(() => {
		if (cooldown <= 0) return;
		const timer = setInterval(() => {
			setCooldown((current) => {
				if (current <= 1) {
					setAnnouncement("You can resend the confirmation email now.");
					return 0;
				}
				return current - 1;
			});
		}, 1000);
		return () => clearInterval(timer);
	}, [cooldown]);

	async function sendRequest(formElement: HTMLFormElement | null, resend: boolean) {
		if (!selected || inFlight.current || sending) return;
		if (!resend && status === "done") return;
		if (resend && cooldown > 0) return;

		if (requiresAcceptance && !acceptedScopeChange) {
			setStatus("accept_required");
			return;
		}

		inFlight.current = true;
		try {
			if (!normalizeEmail(email)) {
				setStatus("invalid");
				input.current?.focus();
				return;
			}
			const website = formElement ? new FormData(formElement).get("website") : "";
			setStatus("sending");
			if (!resend) sendAlertMetric("submit", selected.kind);

			let turnstileToken: string;
			try {
				turnstileToken = await getToken();
			} catch (error) {
				if (error instanceof TurnstileError && error.reason === "blocked") {
					setStatus("challenge_blocked");
				} else {
					setStatus("challenge");
				}
				return;
			}

			const response = await fetch("/api/alerts/subscribe", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					version: 2,
					email,
					kind: selected.kind,
					value: selected.value,
					resend,
					website,
					turnstileToken,
				}),
			});

			if (response.status === 400) {
				setStatus("invalid");
				input.current?.focus();
			} else if (response.status === 409) {
				setStatus("stale");
			} else if (response.status === 422) {
				setStatus("challenge");
			} else if (response.status === 503) {
				setStatus("unavailable");
			} else if (response.status === 200 && (await response.json().catch(() => null))?.ok === true) {
				setStatus("done");
				setCooldown(RESEND_COOLDOWN_SECONDS);
				setAnnouncement("Request received. If this email can receive alerts, a confirmation link is on its way.");
			} else {
				setStatus("error");
			}
		} catch {
			setStatus("error");
		} finally {
			inFlight.current = false;
			reset();
		}
	}

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		void sendRequest(event.currentTarget, false);
	}

	if (resolution.status === "unsupported") {
		return (
			<div className="text-left text-sm font-normal text-ink">
				<h2 className="break-words pr-8 text-lg font-semibold leading-6 sm:pr-0">
					This search can&apos;t be saved as an alert yet
				</h2>
				<p className="mt-2 break-words text-ink-muted">{resolution.reason}</p>
				{resolution.unsupported.length > 0 && (
					<div className="mt-3 rounded-control border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-ink">
						<span className="font-semibold">Can&apos;t be saved: </span>
						<span className="break-words">{resolution.unsupported.join(", ")}</span>
					</div>
				)}
				<div className="mt-4 flex flex-wrap gap-2">
					{onClearFilters && (
						<Button
							type="button"
							autoFocus
							onClick={() => {
								onClearFilters();
								onClose();
							}}
							className="flex-1"
							style={accentFill}
						>
							Clear filters
						</Button>
					)}
					<Button type="button" variant="outline" autoFocus={!onClearFilters} onClick={onClose} className="flex-1">
						Cancel
					</Button>
				</div>
			</div>
		);
	}

	if (resolution.status === "choose" && !selected) {
		return (
			<div className="text-left text-sm font-normal text-ink">
				<h2 className="break-words pr-8 text-lg font-semibold leading-6 sm:pr-0">
					Choose which alert to follow
				</h2>
				<p className="mt-2 break-words text-ink-muted">{resolution.reason}</p>
				{resolution.unsupported.length > 0 && (
					<div className="mt-3 rounded-control border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-ink">
						<span className="font-semibold">Not included: </span>
						<span className="break-words">{resolution.unsupported.join(", ")}</span>
					</div>
				)}
				<fieldset className="mt-3 space-y-2">
					<legend className="sr-only">Choose a supported alert</legend>
					{resolution.alternatives.map((alternative, index) => (
						<Button
							key={targetKey(alternative)}
							type="button"
							variant="outline"
							autoFocus={index === 0}
							onClick={() => {
								setSelected(alternative);
								setAcceptedScopeChange(false);
								setStatus("idle");
							}}
							className="w-full flex-col items-start whitespace-normal px-3.5 py-2.5 text-left"
						>
							<span className="max-w-full break-words">
								{alternativeLabel(alternative)}
							</span>
							{alternative.description && (
								<span className="mt-0.5 max-w-full break-words text-xs font-normal text-ink-muted">
									{alternative.description}
								</span>
							)}
						</Button>
					))}
				</fieldset>
				<Button type="button" variant="outline" onClick={onClose} className="mt-3 w-full">
					Cancel
				</Button>
			</div>
		);
	}

	const activeTarget = selected ?? (resolution.status === "exact" ? resolution.target : null);
	if (!activeTarget) return null;

	const heading = targetHeading(activeTarget);
	const noCurrentMatches = resolution.status === "exact" && Boolean(resolution.noCurrentMatches);
	const droppedFilters = resolution.status === "choose" ? resolution.unsupported : [];
	const dateRangeDropped = resolution.status === "choose" && Boolean(resolution.dateRangeDropped);
	const describedBy = [showSchoolHint ? `${emailId}-school` : null, `${emailId}-status`]
		.filter(Boolean)
		.join(" ");

	return (
		<form onSubmit={handleSubmit} noValidate className="text-left text-sm font-normal text-ink">
			<h2 className="break-words pr-8 text-lg font-semibold leading-6 sm:pr-0">{heading}</h2>
			<p className="mt-1 text-ink-muted">
				We&apos;ll email you on Mondays and Thursdays when we find new matches.
			</p>

			{noCurrentMatches && (
				<p className="mt-2.5 rounded-control border border-border bg-gray-50 p-2.5 text-xs leading-5 text-ink-muted">
					No jobs match right now. Mail starts when new matching roles appear.
				</p>
			)}

			{droppedFilters.length > 0 && (
				<p className="mt-2.5 break-words rounded-control border border-amber-200 bg-amber-50 p-2.5 text-xs leading-5 text-ink">
					<span className="font-semibold">Not included: </span>
					{droppedFilters.join(", ")}.
					{dateRangeDropped && " Future emails contain newly found jobs."}
				</p>
			)}

			{resolution.status === "choose" && status !== "done" && (
				<button
					type="button"
					onClick={() => {
						setSelected(null);
						setAcceptedScopeChange(false);
						setStatus("idle");
					}}
					className={cn(linkClass, "mt-1 text-xs")}
					style={linkStyle}
				>
					Choose a different alert
				</button>
			)}

			<div hidden={status === "done"} className="mt-3">
				<label htmlFor={emailId} className="font-medium">
					Email address
				</label>
				<Input
					ref={input}
					id={emailId}
					type="email"
					name="email"
					inputMode="email"
					autoComplete="email"
					autoCapitalize="none"
					spellCheck={false}
					autoFocus
					required
					readOnly={sending}
					aria-invalid={status === "invalid"}
					aria-describedby={describedBy}
					placeholder="you@example.com"
					className="mt-1 aria-invalid:border-red-700"
					value={email}
					onChange={(event) => {
						setEmail(event.target.value);
						if (status === "invalid" || status === "error" || status === "unavailable" || status === "challenge" || status === "challenge_blocked") {
							setStatus("idle");
						}
					}}
				/>
				{suggestion && (
					<button
						type="button"
						disabled={sending}
						className={cn(linkClass, "mt-1 break-all")}
						style={linkStyle}
						onClick={() => {
							setEmail(suggestion);
							setStatus("idle");
							input.current?.focus();
						}}
					>
						Did you mean {suggestion}?
					</button>
				)}
				{showSchoolHint && (
					<p id={`${emailId}-school`} className="mt-1.5 text-xs leading-4 text-ink-muted">
						Use a personal email if you can. School inboxes often close after graduation.
					</p>
				)}
				{requiresAcceptance && (
					<label htmlFor={acceptId} className="mt-3 flex min-h-11 cursor-pointer items-start gap-2.5 text-xs leading-5 text-ink-muted">
						<input
							id={acceptId}
							type="checkbox"
							checked={acceptedScopeChange}
							onChange={(event) => {
								setAcceptedScopeChange(event.target.checked);
								if (status === "accept_required") setStatus("idle");
							}}
							className="mt-0.5 size-4 shrink-0 accent-ink"
						/>
						<span>I agree to receive new matches beyond this date range.</span>
					</label>
				)}
				<input type="text" name="website" className="sr-only" aria-hidden="true" tabIndex={-1} autoComplete="off" />
			</div>

			<div ref={container} />

			<div id={`${emailId}-status`} aria-live="polite" aria-atomic="true">
				{sending && <span className="sr-only">Sending…</span>}
				{status === "invalid" && (
					<p className={errorClass}>Enter a valid email address.</p>
				)}
				{status === "accept_required" && (
					<p className={errorClass}>Please confirm the updated alert scope above to continue.</p>
				)}
				{status === "stale" && (
					<div className="mt-2 rounded-control border border-amber-200 bg-amber-50 p-2.5 text-xs leading-5 text-ink">
						<p>This alert is no longer available for the current listings. Refresh the page or pick another search.</p>
						<button
							type="button"
							onClick={() => window.location.reload()}
							className={cn(linkClass, "mt-1.5")}
						>
							Refresh page
						</button>
					</div>
				)}
				{status === "challenge" && (
					<p className={errorClass}>
						Verification expired or couldn&apos;t complete. Please try again.
					</p>
				)}
				{status === "challenge_blocked" && (
					<p className={errorClass}>
						Security check couldn&apos;t load. If an extension or network filter is blocking Cloudflare Turnstile, allow it and try again.
					</p>
				)}
				{status === "unavailable" && (
					<p className={errorClass}>
						Alert signup is temporarily unavailable. Please try again in a moment.
					</p>
				)}
				{status === "error" && (
					<p className={errorClass}>Something went wrong. Please try again.</p>
				)}
				{status === "done" && (
					<div className="mt-4 break-words rounded-card border border-border bg-gray-50 p-3">
						<p className="font-semibold">
							If this email can receive alerts, a confirmation link is on its way
						</p>
						<p className="mt-1 text-xs leading-5 text-ink-muted">
							Check your spam folder. To limit unwanted mail, extra requests may wait until tomorrow.
						</p>
						<p className="mt-1.5 break-all text-xs text-ink-muted">
							{maskEmail(email)}
						</p>
					</div>
				)}
			</div>
			{announcement && <span className="sr-only" aria-live="polite">{announcement}</span>}

			{status === "done" ? (
				<div className="mt-3 flex flex-col gap-1.5">
					<Button
						type="button"
						variant="outline"
						disabled={cooldown > 0 || sending}
						onClick={() => void sendRequest(null, true)}
						className="w-full"
					>
						{cooldown > 0 ? `Resend email (${cooldown}s)` : "Resend email"}
					</Button>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<button
							type="button"
							className={linkClass}
							style={linkStyle}
							onClick={() => {
								setStatus("idle");
								setCooldown(0);
								requestAnimationFrame(() => {
									input.current?.focus();
									input.current?.select();
								});
							}}
						>
							Change email
						</button>
						<button
							type="button"
							className={linkClass}
							style={linkStyle}
							onClick={onClose}
						>
							Back to matching jobs
						</button>
					</div>
				</div>
			) : (
				<>
					<Button
						type="submit"
						disabled={sending}
						className="mt-4 w-full"
						style={accentFill}
						{...(neutral ? { "data-neutral-accent": "true" } : {})}
					>
						{sending
							? "Sending…"
							: status === "challenge" || status === "challenge_blocked" || status === "unavailable" || status === "error"
								? "Try again"
								: "Send me job alerts"}
					</Button>
					<p className="mt-2 text-center text-xs leading-5 text-ink-muted">
						Free. Unsubscribe in one click.{" "}
						<Link href="/privacy" className="underline underline-offset-2 hover:text-ink">
							How we use your email
						</Link>
					</p>
				</>
			)}
		</form>
	);
}

const mobileQuery = "(width < 640px)";

function subscribeToWidth(onChange: () => void) {
	const media = window.matchMedia(mobileQuery);
	media.addEventListener("change", onChange);
	return () => media.removeEventListener("change", onChange);
}

function AlertControl(props: AlertButtonProps) {
	const mobile = useSyncExternalStore(subscribeToWidth, () => window.matchMedia(mobileQuery).matches, () => false);
	const dialog = useRef<HTMLDialogElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const [sheetOpen, setSheetOpen] = useState(false);
	const [popoverOpen, setPopoverOpen] = useState(false);

	const resolution = normalizeResolution(props);
	const { accent, onClearFilters } = props;
	const neutral = isNeutralAccent(accent);
	const title = resolution.status === "exact"
		? targetHeading(resolution.target)
		: resolution.status === "choose"
			? "Choose which alert to follow"
			: "This search can't be saved as an alert yet";

	const recordOpen = () => {
		sendAlertMetric("open", metricKindFor(resolution));
	};

	const closeSheet = () => {
		dialog.current?.close();
	};

	const button = (
		<button
			ref={trigger}
			type="button"
			aria-haspopup="dialog"
			onClick={mobile ? () => {
				dialog.current?.showModal();
				setSheetOpen(true);
				recordOpen();
			} : undefined}
			className={cn(
				"inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-3.5",
				neutral && "border-ink bg-ink/8 text-ink"
			)}
			style={
				neutral
					? undefined
					: { color: accent, borderColor: accent, backgroundColor: `color-mix(in srgb, ${accent} 8%, white)` }
			}
		>
			<Bell aria-hidden className="size-4 shrink-0" />
			<span>Get free alerts</span>
		</button>
	);

	if (mobile || sheetOpen) return (
		<>
			{button}
			<dialog
				ref={dialog}
				aria-label={title}
				onClose={() => {
					setSheetOpen(false);
					trigger.current?.focus();
				}}
				className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-card bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink backdrop:bg-black/40"
			>
				{sheetOpen && (
					<AlertForm
						resolution={resolution}
						accent={accent}
						onClose={closeSheet}
						onClearFilters={onClearFilters}
					/>
				)}
				<Button
					type="button"
					variant="text"
					size="icon"
					aria-label="Close"
					onClick={closeSheet}
					className="absolute right-2 top-2 hover:bg-accent"
				>
					<X aria-hidden className="size-5" />
				</Button>
			</dialog>
		</>
	);

	return (
		<Popover
			open={popoverOpen}
			onOpenChange={(next) => {
				if (next && !popoverOpen) recordOpen();
				setPopoverOpen(next);
			}}
		>
			<PopoverTrigger asChild>{button}</PopoverTrigger>
			<PopoverContent
				align="end"
				sideOffset={8}
				aria-label={title}
				className="max-h-[var(--radix-popover-content-available-height)] w-[min(360px,calc(100vw-1.5rem))] overflow-y-auto rounded-card border-border bg-white p-5 text-ink shadow-lg"
			>
				<AlertForm
					resolution={resolution}
					accent={accent}
					onClose={() => setPopoverOpen(false)}
					onClearFilters={onClearFilters}
				/>
			</PopoverContent>
		</Popover>
	);
}

export function AlertButton(props: AlertButtonProps) {
	if (process.env.NEXT_PUBLIC_ALERTS_ENABLED !== "true") return null;
	if (process.env.NODE_ENV === "production" && !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) return null;
	const paths = process.env.NEXT_PUBLIC_ALERTS_PATHS?.trim();
	if (paths && !paths.split(",").map(path => path.trim()).includes(props.pagePath ?? "/")) return null;
	return <AlertControl {...props} />;
}
