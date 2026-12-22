type Env = Record<string, unknown>;

function optional(env: Env, key: string) {
	const value = env[key];
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function required(env: Env, key: string) {
	const value = optional(env, key);
	if (!value) throw new Error(`Missing ${key}`);
	return value;
}

export function dbConfig(env: Env) {
	return {
		supabaseUrl: required(env, "SUPABASE_URL"),
		serviceKey: required(env, "SUPABASE_SERVICE_ROLE_KEY"),
	};
}

export function linkConfig(env: Env) {
	const siteUrl = optional(env, "NEXT_PUBLIC_SITE_URL") ?? "https://h1bcapexemptjobs.com";
	return {
		...dbConfig(env),
		tokenSecret: required(env, "ALERTS_TOKEN_SECRET"),
		siteUrl: siteUrl.replace(/\/+$/, ""),
	};
}

// Closing signup does not interrupt existing subscribers, but a missing or misspelled mode stops all mail.
export function rollout(env: Env) {
	const open = env.ALERTS_SIGNUP_MODE === "public";
	return { open, canMail: open || env.ALERTS_SIGNUP_MODE === "closed" };
}

export function cronConfig(env: Env) {
	return {
		...linkConfig(env),
		anonKey: required(env, "SUPABASE_ANON_KEY"),
		sendingEnabled: env.ALERTS_SENDING_ENABLED === "true",
		founderEmail: optional(env, "ALERTS_FOUNDER_EMAIL"),
		replyTo: optional(env, "ALERTS_REPLY_TO"),
	};
}

export function alertsConfig(env: Env) {
	return {
		...cronConfig(env),
		turnstileSecret: required(env, "TURNSTILE_SECRET_KEY"),
	};
}

export type AlertsConfig = ReturnType<typeof alertsConfig>;
