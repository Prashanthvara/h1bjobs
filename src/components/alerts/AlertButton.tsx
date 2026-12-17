"use client";

import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Bell, X } from "lucide-react";
import { useTurnstile } from "@/components/alerts/useTurnstile";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { normalizeEmail, suggestEmail } from "@/lib/alerts/email";
import type { AlertTarget } from "@/lib/alerts/types";

type AlertButtonProps = AlertTarget & { accent: string };
type Status = "idle" | "sending" | "done" | "invalid" | "error";

function AlertForm({ kind, value, label, accent }: AlertButtonProps) {
	const [email, setEmail] = useState("");
	const [status, setStatus] = useState<Status>("idle");
	const emailId = useId();
	const input = useRef<HTMLInputElement>(null);
	const inFlight = useRef(false);
	const { container, getToken, reset } = useTurnstile();
	const suggestion = suggestEmail(email);
	const sending = status === "sending";

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (inFlight.current || sending || status === "done") return;
		inFlight.current = true;
		try {
			if (!normalizeEmail(email)) {
				setStatus("invalid");
				input.current?.focus();
				return;
			}
			const website = new FormData(event.currentTarget).get("website");
			setStatus("sending");
			const turnstileToken = await getToken();
			const response = await fetch("/api/alerts/subscribe", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email, kind, value, website, turnstileToken }),
			});
			if (response.status === 400) setStatus("invalid");
			else if (response.status === 200 && (await response.json())?.ok === true) setStatus("done");
			else setStatus("error");
		} catch {
			setStatus("error");
		} finally {
			inFlight.current = false;
			reset();
		}
	}

	return (
		<form onSubmit={submit} noValidate className="text-left text-sm font-normal text-[#0A0A0A]">
			<h2 className="break-words pr-6 text-lg font-semibold leading-6 sm:pr-0">New {label}, by email</h2>
			<p className="mt-1 text-gray-600">Monday and Thursday mornings, only when there&apos;s something new.</p>
			<div hidden={status === "done"} className="mt-4">
				<label htmlFor={emailId} className="font-medium">Email</label>
				<input
					ref={input}
					id={emailId}
					type="email"
					name="email"
					autoComplete="email"
					autoFocus
					required
					readOnly={sending}
					aria-invalid={status === "invalid"}
					aria-describedby={`${emailId}-hint ${emailId}-status`}
					placeholder="you@example.com"
					className="mt-1 h-11 w-full rounded-lg border border-gray-300 px-3 text-base"
					value={email}
					onChange={(event) => {
						setEmail(event.target.value);
						setStatus("idle");
					}}
				/>
				{suggestion && (
					<button
						type="button"
						disabled={sending}
						className="mt-1 break-all text-left font-medium underline"
						style={{ color: accent }}
						onClick={() => {
							setEmail(suggestion);
							setStatus("idle");
							input.current?.focus();
						}}
					>
						Did you mean {suggestion}?
					</button>
				)}
				<p id={`${emailId}-hint`} className="mt-1.5 text-xs leading-4 text-gray-600">
					Use a personal email. School inboxes often close after graduation.
				</p>
				<input type="text" name="website" className="sr-only" aria-hidden="true" tabIndex={-1} autoComplete="off" />
			</div>
			<div ref={container} />
			<div id={`${emailId}-status`} aria-live="polite" aria-atomic="true">
				{sending && <span className="sr-only">Sending…</span>}
				{status === "invalid" && <p className="mt-2 text-red-700">Enter a valid email</p>}
				{status === "error" && <p className="mt-2 text-red-700">Something went wrong. Try again.</p>}
				{status === "done" && (
					<p className="mt-4 break-words">
						<strong className="block">Check your inbox to confirm</strong>
						{email.trim().replace(/^(.).*@/, "$1•••@")}
					</p>
				)}
			</div>
			{status === "done" ? (
				<button
					type="button"
					className="mt-2 font-medium underline"
					style={{ color: accent }}
					onClick={() => {
						setStatus("idle");
						requestAnimationFrame(() => {
							input.current?.focus();
							input.current?.select();
						});
					}}
				>
					Wrong address? Change it
				</button>
			) : (
				<>
					<button
						type="submit"
						disabled={sending}
						className="mt-4 h-11 w-full rounded-lg font-semibold text-white disabled:opacity-60"
						style={{ backgroundColor: accent }}
					>
						{sending ? "Sending…" : "Notify me"}
					</button>
					<p className="mt-2 text-center text-xs text-gray-600">Free. Unsubscribe in one click.</p>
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
	const { accent } = props;
	const title = `New ${props.label}, by email`;
	const button = (
		<button
			ref={trigger}
			type="button"
			aria-haspopup="dialog"
			onClick={mobile ? () => {
				dialog.current?.showModal();
				setSheetOpen(true);
			} : undefined}
			className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-semibold hover:underline"
			style={{ color: accent, borderColor: accent, backgroundColor: `color-mix(in srgb, ${accent} 8%, transparent)` }}
		>
			<Bell aria-hidden className="size-4" />
			Get alerts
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
				className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop:bg-black/40"
			>
				{sheetOpen && <AlertForm {...props} />}
				<button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="absolute right-2 top-2 grid size-11 place-items-center">
					<X aria-hidden className="size-5" />
				</button>
			</dialog>
		</>
	);

	return (
		<Popover>
			<PopoverTrigger asChild>{button}</PopoverTrigger>
			<PopoverContent align="end" sideOffset={8} aria-label={title} className="max-h-[var(--radix-popover-content-available-height)] w-[340px] overflow-y-auto rounded-xl p-5 shadow-lg">
				<AlertForm {...props} />
			</PopoverContent>
		</Popover>
	);
}

export function AlertButton(props: AlertButtonProps) {
	if (process.env.NEXT_PUBLIC_ALERTS_ENABLED !== "true") return null;
	if (process.env.NODE_ENV === "production" && !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) return null;
	return <AlertControl {...props} />;
}
