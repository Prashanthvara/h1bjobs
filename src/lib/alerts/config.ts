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

// Scope stays pinned when signup is closed or the recipient list is cleared.
function pilotScope(env: Env) {
	if (env.ALERTS_DB_SCOPE !== undefined && env.ALERTS_DB_SCOPE !== "pilot") {
		throw new Error("Invalid ALERTS_DB_SCOPE");
	}
	return env.ALERTS_DB_SCOPE === "pilot" || env.ALERTS_SIGNUP_MODE === "pilot" || !!optional(env, "ALERTS_PILOT_EMAILS");
}

export function dbConfig(env: Env) {
	return {
		pilot: pilotScope(env),
		supabaseUrl: required(env, "SUPABASE_URL"),
		serviceKey: required(env, "SUPABASE_SERVICE_ROLE_KEY"),
	};
}

export function linkConfig(env: Env) {
	const db = dbConfig(env);
	const siteUrl = db.pilot ? required(env, "NEXT_PUBLIC_SITE_URL")
		: optional(env, "NEXT_PUBLIC_SITE_URL") ?? "https://h1bcapexemptjobs.com";
	return {
		...db,
		tokenSecret: required(env, "ALERTS_TOKEN_SECRET"),
		siteUrl: siteUrl.replace(/\/+$/, ""),
	};
}

export function rollout(env: Env) {
	const mode = env.ALERTS_SIGNUP_MODE;
	if (pilotScope(env)) {
		const recipients = mode === "pilot" || mode === "closed"
			? (optional(env, "ALERTS_PILOT_EMAILS") ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)
			: [];
		return { open: mode === "pilot", recipients };
	}
	// Closing production signup does not interrupt existing subscribers.
	return { open: mode === "public", recipients: mode === "public" || mode === "closed" ? null : [] };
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
