export interface AlertsConfig {
	supabaseUrl: string;
	serviceKey: string;
	anonKey: string;
	tokenSecret: string;
	turnstileSecret: string;
	siteUrl: string;
	sendingEnabled: boolean;
	founderEmail: string | null;
	replyTo: string | null;
}

export function alertsConfig(env: Record<string, unknown>): AlertsConfig {
	function optional(key: string): string | null {
		const value = env[key];
		return typeof value === "string" && value.length > 0 ? value : null;
	}

	function required(key: string): string {
		const value = optional(key);
		if (!value) throw new Error(`Missing ${key}`);
		return value;
	}

	return {
		supabaseUrl: required("SUPABASE_URL"),
		serviceKey: required("SUPABASE_SERVICE_ROLE_KEY"),
		anonKey: required("SUPABASE_ANON_KEY"),
		tokenSecret: required("ALERTS_TOKEN_SECRET"),
		turnstileSecret: required("TURNSTILE_SECRET_KEY"),
		siteUrl: (optional("NEXT_PUBLIC_SITE_URL") ?? "https://h1bcapexemptjobs.com").replace(/\/+$/, ""),
		sendingEnabled: env.ALERTS_SENDING_ENABLED === "true",
		founderEmail: optional("ALERTS_FOUNDER_EMAIL"),
		replyTo: optional("ALERTS_REPLY_TO"),
	};
}
