// Print only. Keep this out of the production migration chain. Refuse changed
// inputs until their DDL and all references inside function bodies are reviewed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const reviewed = [
	["20261217000100_h1b_alerts.sql", "dbd23394d3d9e24ea99cfeaa722b0e5e9da085a8fc8230260de0b46115bf22b6"],
	["20261221000000_alert_delivery.sql", "4fb7b16043ea35d0fe49b2e12b6f3404462c7eea0b063742bd6b853c4afed1a1"],
];

export function pilotSql() {
	const sql = reviewed.map(([file, hash]) => {
		const source = readFileSync(new URL("../supabase/migrations/" + file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
		if (createHash("sha256").update(source).digest("hex") !== hash) throw Error("Review changed pilot input " + file);
		return source;
	}).join("\n")
		.replace("create extension if not exists citext with schema extensions;", "")
		.replace("create schema if not exists h1b_alerts;", "create schema h1b_alerts;")
		.replaceAll("h1b_alerts", "h1b_alerts_pilot")
		.replaceAll("public.alerts_", "public.pilot_alerts_");
	if (/\bh1b_alerts\b|\bpublic\.(?!pilot_alerts_)|create extension/i.test(sql)) throw Error("Unsafe pilot DDL");
	return `begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';
do $guard$
begin
  if to_regtype('extensions.citext') is null then
    raise exception 'Pilot requires existing extensions.citext';
  end if;
  if exists (select 1 from pg_proc where pronamespace='public'::regnamespace and starts_with(proname,'pilot_alerts_')) then
    raise exception 'Pilot functions already exist';
  end if;
end;
$guard$;
${sql}
notify pgrst, 'reload schema';
commit;
`;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) process.stdout.write(pilotSql());
