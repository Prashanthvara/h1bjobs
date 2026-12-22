"use client";

import { useCallback, useEffect, useRef } from "react";

interface Turnstile {
	render(container: HTMLElement, options: {
		sitekey: string;
		action: string;
		appearance: "interaction-only";
		theme: "light";
		execution: "execute";
		callback: (token: string) => void;
		"error-callback": () => void;
		"expired-callback": () => void;
		"timeout-callback": () => void;
	}): string;
	execute(id: string): void;
	reset(id: string): void;
	remove(id: string): void;
}

declare global {
	interface Window {
		turnstile?: Turnstile;
	}
}

export type TurnstileFailureReason = "blocked" | "expired" | "timeout" | "error";

export class TurnstileError extends Error {
	readonly reason: TurnstileFailureReason;
	constructor(reason: TurnstileFailureReason, message: string) {
		super(message);
		this.name = "TurnstileError";
		this.reason = reason;
	}
}

let loading: Promise<Turnstile> | undefined;

function loadTurnstile() {
	if (window.turnstile) return Promise.resolve(window.turnstile);
	loading ??= new Promise<Turnstile>((resolve, reject) => {
		const script = document.createElement("script");
		script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
		script.async = true;
		script.defer = true;
		const fail = () => {
			script.remove();
			loading = undefined;
			reject(new TurnstileError("blocked", "Turnstile failed to load"));
		};
		script.onerror = fail;
		script.onload = () => window.turnstile ? resolve(window.turnstile) : fail();
		document.head.appendChild(script);
	});
	return loading;
}

export function useTurnstile() {
	const container = useRef<HTMLDivElement>(null);
	const widget = useRef<{ api: Turnstile; id: string } | null>(null);
	const pending = useRef<((token?: string, reason?: TurnstileFailureReason) => void) | null>(null);
	const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

	const ensureWidget = useCallback(async () => {
		if (!sitekey) return;
		const api = await loadTurnstile();
		if (!container.current) return;
		if (!widget.current) {
			const id = api.render(container.current, {
				sitekey,
				action: "alert-signup",
				appearance: "interaction-only",
				theme: "light",
				execution: "execute",
				callback: (token) => pending.current?.(token),
				"error-callback": () => pending.current?.(undefined, "error"),
				"expired-callback": () => pending.current?.(undefined, "expired"),
				"timeout-callback": () => pending.current?.(undefined, "timeout"),
			});
			widget.current = { api, id };
		}
		return widget.current;
	}, [sitekey]);

	useEffect(() => {
		// Warm up on open. A failed script load can be retried on submit.
		ensureWidget().catch(() => {});
		return () => {
			pending.current?.(undefined, "error");
			if (widget.current) {
				try {
					widget.current.api.remove(widget.current.id);
				} catch {
					// Ignore cleanup errors if the widget was already torn down.
				}
			}
			widget.current = null;
		};
	}, [ensureWidget]);

	function getToken(): Promise<string> {
		if (!sitekey && process.env.NODE_ENV === "development") return Promise.resolve("dev");
		return new Promise((resolve, reject) => {
			const finish = (token?: string, reason: TurnstileFailureReason = "error") => {
				if (pending.current !== finish) return;
				clearTimeout(timer);
				pending.current = null;
				if (token) resolve(token);
				else reject(new TurnstileError(reason, `Turnstile verification failed (${reason})`));
			};
			// The deadline includes script loading, not just the challenge.
			const timer = setTimeout(() => finish(undefined, "timeout"), 30_000);
			pending.current = finish;
			ensureWidget().then((ready) => {
				if (!ready) finish(undefined, "blocked");
				else if (pending.current === finish) ready.api.execute(ready.id);
			}).catch((err: unknown) => {
				const reason = err instanceof TurnstileError ? err.reason : "blocked";
				finish(undefined, reason);
			});
		});
	}

	function reset() {
		if (!widget.current) return;
		try {
			widget.current.api.reset(widget.current.id);
		} catch {
			// Ignore reset errors if the widget script was blocked or unloaded.
		}
	}

	return { container, getToken, reset };
}
