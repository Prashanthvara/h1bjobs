"use client";

import { useCallback, useEffect, useRef } from "react";

interface Turnstile {
	render(container: HTMLElement, options: {
		sitekey: string;
		action: string;
		appearance: "interaction-only";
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
			reject(new Error("Turnstile failed to load"));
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
	const pending = useRef<((token?: string) => void) | null>(null);
	const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

	const ensureWidget = useCallback(async () => {
		if (!sitekey) return;
		const api = await loadTurnstile();
		if (!container.current) return;
		if (!widget.current) {
			const fail = () => pending.current?.();
			const id = api.render(container.current, {
				sitekey,
				action: "alert-signup",
				appearance: "interaction-only",
				execution: "execute",
				callback: (token) => pending.current?.(token),
				"error-callback": fail,
				"expired-callback": fail,
				"timeout-callback": fail,
			});
			widget.current = { api, id };
		}
		return widget.current;
	}, [sitekey]);

	useEffect(() => {
		// Warm up on open. A failed script load can be retried on submit.
		ensureWidget().catch(() => {});
		return () => {
			pending.current?.();
			if (widget.current) widget.current.api.remove(widget.current.id);
			widget.current = null;
		};
	}, [ensureWidget]);

	function getToken(): Promise<string> {
		if (!sitekey && process.env.NODE_ENV === "development") return Promise.resolve("dev");
		return new Promise((resolve, reject) => {
			const finish = (token?: string) => {
				if (pending.current !== finish) return;
				clearTimeout(timer);
				pending.current = null;
				if (token) resolve(token);
				else reject(new Error("Turnstile verification failed"));
			};
			// The deadline includes script loading, not just the challenge.
			const timer = setTimeout(finish, 30_000);
			pending.current = finish;
			ensureWidget().then((ready) => {
				if (!ready) finish();
				else if (pending.current === finish) ready.api.execute(ready.id);
			}).catch(() => finish());
		});
	}

	function reset() {
		if (widget.current) widget.current.api.reset(widget.current.id);
	}

	return { container, getToken, reset };
}
