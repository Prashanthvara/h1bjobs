# Email alerts: owner runbook

Keep new signups closed and sending off until the database and private pilot are ready. Never record credentials, live confirmation URLs or recipient addresses in this document. [Offline previews and readiness checks](email-alerts-checks.md) are available before configuring a live sender.

Mail is sent Monday and Thursday at 11:00 UTC, retried at 12:00, with a watchdog check at 13:00. One cron expression (`0 * * * *`) drives all of it.

## Before you start

- [ ] Branch `feat/email-alerts` is reviewed and merged.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build:cf` pass.

## 1. Check the Cloudflare account

- [ ] Confirm the account can send to unverified recipients, handle the event queues and complete a full run within the Worker budget. Check current [sending quotas](https://developers.cloudflare.com/email-service/platform/limits/) for this account. Reserve headroom for confirmations, retries and other senders on the account.

## 2. Ask Cloudflare about transactional use

- [ ] Open a support ticket or ask in the Email Sending onboarding: "Subscribers opt in by double opt-in to a twice-weekly digest of new job listings matching their saved alert. Each message has one-click unsubscribe (RFC 8058) and a postal address. Does this count as transactional mail under the Email Sending terms?"
- [ ] Keep the answer. If Cloudflare says no, stop here: the product has to move to a different sender.
- Every email the system sends is transactional: confirmation, digest, and an owner watchdog notice. There are no promotions, sponsors or referral links, and there must never be any.

## 3. Onboard the domain in Email Sending

- [ ] Dashboard, Email Sending (Compute, Email Service), add `h1bcapexemptjobs.com`.
- [ ] The sender is `H1B Cap-Exempt Jobs <alerts@h1bcapexemptjobs.com>`. The Worker binding is `EMAIL` (already in `wrangler.jsonc` as `send_email`).

## 4. Verify DNS

- [ ] Compare Cloudflare's onboarding records with the actual sender and return-path domains. Check DKIM, return-path MX and SPF, and DMARC. Keep the existing rejection policy. Avoid changing apex SPF or relaxing alignment solely because the checker reports strict mode.
- [ ] Inspect real pilot headers for SPF, DKIM and DMARC passes, including alignment with the From domain. A subdomain return path may rely on aligned DKIM under strict DMARC. Resolve authentication failures before wider delivery.
- [ ] Verify the postal address and use a monitored Reply-To address.

## 5. Turnstile widget

- [ ] Dashboard, Turnstile, add widget. Hostnames: `h1bcapexemptjobs.com` and `www.h1bcapexemptjobs.com`. Mode: managed (the site renders it as interaction-only).
- [ ] The server verifies the action `alert-signup` and the hostname, so keep that action string exactly.
- [ ] Note the site key (public) and the secret key.

## 6. Secrets and build variables

Run from the repo root. Each command prompts for the value. These are Worker secrets, not committed files.

```
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put ALERTS_TOKEN_SECRET     # value: openssl rand -base64 32   (32+ random bytes)
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put ALERTS_FOUNDER_EMAIL    # you@yourdomain, receives the watchdog and the busy-signup alert
npx wrangler secret put ALERTS_REPLY_TO         # monitored support mailbox
npx wrangler secret put ALERTS_SIGNUP_MODE      # closed initially
npx wrangler secret put ALERTS_HEARTBEAT_URL    # independent HTTPS monitor expecting an hourly POST
```

- Generate the token secret with `openssl rand -base64 32`. Store it in your password manager. Changing it later invalidates every manage link already emailed (manage tokens are 60 days) and every unsubscribe link ever sent, so treat it as permanent.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY` are also needed as Worker secrets. The site only has them at build time, and the cron and queue handlers read the Worker environment, not the build. The same values as the site's are fine. Check which secrets are already set with `npx wrangler secret list`, and only `put` the ones that are missing.
- Build-time variables (read when `npm run build:cf` runs, so put them in `.env.local` or your shell on the machine that deploys):

  ```
  NEXT_PUBLIC_TURNSTILE_SITE_KEY=<site key from step 5>
  NEXT_PUBLIC_ALERTS_ENABLED=      # leave unset or "false" until step 11
  ```

- [ ] Do not set `ALERTS_SENDING_ENABLED` yet. Leaving it unset keeps sending off.

## 7. Apply the migrations to production

Review migration history and apply only missing migrations in order. Test the migrations in disposable local PostgreSQL first. For an owner-only pilot on an existing project, skip production alert migrations and follow section 10. Pause sends and wait for in-flight runs to finish before upgrading.

1. `supabase/migrations/20261217000000_job_first_seen_at.sql`
2. `supabase/migrations/20261217000100_h1b_alerts.sql`
3. `supabase/migrations/20261221000000_alert_delivery.sql`

- [ ] Apply the first migration outside the job-scrape window. `create index` takes a lock that blocks writes to `public.job` while the index builds, and the scraper inserts jobs. The table is small so it is brief, but do not overlap a scrape. If you want no write lock at all, run these statements one by one, outside a transaction (SQL editor with no `begin`, not the MCP `apply_migration` wrapper):

  ```sql
  alter table public.job add column if not exists first_seen_at timestamptz;
  alter table public.job alter column first_seen_at set default now();
  create index concurrently if not exists job_first_seen_at_idx
    on public.job (first_seen_at) where first_seen_at is not null;
  ```

  Existing jobs stay `NULL` on purpose. Only jobs inserted from now on get a time, so the first digest has nothing old to blast out.
- [ ] Apply the second migration. It creates the non-exposed `h1b_alerts` schema and the `public.alerts_*` RPC functions, which are executable only by `service_role`.
- [ ] Apply the third migration as one transaction. It preserves old links, adds combined criteria, separates reservations from provider handoff, and snapshots the alert IDs in each delivery.
- [ ] Run `supabase/tests/alerts.sql` and `supabase/tests/alert_delivery.sql` as the migration owner in an isolated test database only. Both roll back. Confirm `select public.alerts_readiness();` returns version 2 through the service role. Check aggregate counts before and after production migration.

## 8. Bounces and complaints

- [ ] Verify the queue `h1b-email-events`, the dead-letter queue `h1b-email-events-dlq`, and the jobs Worker consumer. The binding already exists in the repository. Create only missing resources.
- [ ] Check the active subscription for the sender domain includes both `message.bounced` and `message.complained`. Configure a Cloudflare notification for nonempty dead letters. Use event fixtures to test suppression without generating real complaints.

## 9. Deploy closed

- [ ] Leave `NEXT_PUBLIC_ALERTS_ENABLED` and `ALERTS_SENDING_ENABLED` unset. Set `ALERTS_SIGNUP_MODE=closed`. Run the build, deploy and revalidation with `npm run deploy` in the intended environment. Verify a closed POST responds with 503 before storing an address.
- [ ] Check `npm run alerts:check -- --remote`, the deployed hourly trigger, Worker logs, migration status and private link routes. Verify the external monitor can detect a missing ping. Start paging only when sending is enabled.

## 10. Pilot with controlled inboxes

Use the live job feed with a dedicated pilot schema and password-protected Worker. Keep the live site closed. The server key is project-wide, so the separate namespace protects against accidental writes by the app but does not limit the privileges of a stolen key.

- [ ] Check that `public.job.first_seen_at` is populated, `extensions.citext` exists, and no `h1b_alerts_pilot` schema or `public.pilot_alerts_*` functions exist. If the extension is missing, review its installation separately. If the pilot already exists, check the version and permissions before reuse.
- [ ] Generate the one-time setup with `node scripts/alerts-pilot-sql.mjs > /tmp/alerts-pilot.sql`. Review it and execute it once as a single transaction. It refuses existing pilot objects. Keep this SQL outside the production migration history. Never load fixtures into the live project. Verify all seven tables have RLS enabled, anonymous and authenticated users cannot run the RPCs, and `public.pilot_alerts_readiness()` returns version 2 for the service role.
- [ ] Use a clean build directory, a dedicated Turnstile widget and the exact pilot HTTPS origin for both build-time and runtime `NEXT_PUBLIC_SITE_URL` with no trailing slash. Set the pilot widget site key and `NEXT_PUBLIC_ALERTS_ENABLED=true` at build time only in that directory. Run these commands there.

```sh
npm run build:cf -- --config wrangler.pilot.jsonc --openNextConfigPath open-next.pilot.config.ts
npx wrangler deploy --config wrangler.pilot.jsonc --dry-run
```

- [ ] Inspect the dry run. Expect `jobs-alerts-pilot`, `ALERTS_DB_SCOPE=pilot`, an email binding, assets and no production routes, KV, D1 or queue consumers. Deploy using the same command without `--dry-run`. Never use the default deploy script for the pilot.
- [ ] Use `--config wrangler.pilot.jsonc` for every pilot secret command. Set the database credentials, pilot origin, dedicated Turnstile secret, unique signing key and a random 32-byte base64 password in `ALERTS_PILOT_PASSWORD`. Login uses the username `pilot`. Set `ALERTS_PILOT_EMAILS` to the authorized inboxes only. Include the watchdog address if configured. Confirm reply forwarding before using the sender for replies. Start with signup closed and sending paused.
- [ ] Check unauthorized access, one-click opt-out and the closed form. Run `ALERTS_DB_SCOPE=pilot npm run alerts:check -- --remote` with the pilot environment. This checks the pilot RPC and Worker. The domain event queue remains separate. Monitor provider bounces and complaints and stop on any issue. Do not assume production queue events populate pilot suppressions.
- [ ] Set `ALERTS_SIGNUP_MODE=pilot` and then `ALERTS_SENDING_ENABLED=true` only on the pilot. Verify out-of-list addresses are neither stored nor mailed. The sender independently checks every recipient.
- [ ] Test Gmail, Outlook and an available school inbox. Test the first confirmation, an additional pending request, explicit individual approval in the ten-minute review session, duplicate submissions, resend after cooldown, and an expired link. Link previews must never activate a request. A 200 response alone does not prove mail was accepted.
- [ ] Run one Monday and one Thursday cycle. Verify 11:00 UTC delivery, 12:00 recovery and the 13:00 check. Save redacted authentication evidence per mailbox. Verify HTML, plain text, filtered browse links, direct employer links, a quiet search, one-click unsubscribe, duplicate unsubscribe and individual removal. Check aggregate results below.
- [ ] Exercise a simulated outage, a mixed batch with a mid-run opt-out, twice the pilot load and each rollback switch. Review with consenting testers before expanding.

## 11. Limited public rollout

- [ ] Recheck credentials, sender approval for this use, quota, domain alignment, data retention, privacy contact, trigger, queue and monitor in production. Inspect and reconcile outstanding reservations. Remove pilot-only settings from production.
- [ ] Start with `NEXT_PUBLIC_ALERTS_PATHS=/jobs/research,/jobs/clinical-care` alongside the public key and launch flag. Rebuild, deploy and revalidate. This limits button placement only. The server mode controls whether requests are accepted.
- [ ] With sending enabled, set `ALERTS_SIGNUP_MODE=public`. Verify the first consented signup from form to inbox. Expand after a clean scheduled cycle by clearing the path list and rebuilding. Keep the independent heartbeat monitor active.

## 12. Rollback

- **Broken form** — Set `ALERTS_SIGNUP_MODE=closed` immediately. Hide the button on the next build. Confirmed subscribers continue receiving alerts.
- **Wrong, duplicate or unexpected mail** — Disable `ALERTS_SENDING_ENABLED` and close signup. Account for any in-flight handoffs. Keep suppression, manage and unsubscribe running. Reconcile unknown deliveries before re-enabling. Preserve the tables and token secret.
- **Pilot rollback** — Disable sending and close signup. Keep the pilot scope, recipient list and token keys intact so existing links continue to work.

## Operations notes

### Monitoring and recovery

Use an independent HTTPS heartbeat endpoint in `ALERTS_HEARTBEAT_URL`. The Worker POSTs without a body after a healthy scheduled run while sending is enabled. Configure notification on a missed hourly ping with enough grace for a nine-minute run. Missing database access, unhealthy queues of pending confirmations, recent failed or unknown confirmations and complaints can suppress pings. Check the provider queue and dead-letter alerts separately.

Use Worker logs for `alerts.form` (open or submit, scope and entry point), `alerts.request`, `alerts.confirmation`, `alerts.confirmed`, `alerts.excluded` and `alerts.digest`. Count landing visits with `source=job-alert` as directional only. Do not infer unique people or applications from those visits. Do not export raw request URLs, tokens or addresses.

```sql
select public.alerts_readiness();
select confirmation_state, count(*) from h1b_alerts.alert where status='pending' group by 1;
select created_at::date as cohort, kind, count(*) as requests,
  count(*) filter (where confirmed_at <= created_at + interval '24 hours') as within_day,
  count(*) filter (where confirmed_at <= created_at + interval '7 days') as within_week
from h1b_alerts.alert group by 1,2 order by 1 desc;
```

Snapshot aggregate counts before purging pending rows. Retained rows alone overstate historical conversion. The site reserves one confirmation per address per UTC day and up to 100 provider attempts per day. Extra criteria are saved for the next available slot or explicit approval after confirmation. A resend can be requested after one minute, subject to the same daily budget. Explicit temporary refusals release the address slot for bounded recovery. Unknown handoffs are never retried automatically.

### Watchdog email

At 13:00 UTC on Mondays and Thursdays the Worker emails `ALERTS_FOUNDER_EMAIL` with subject `Job alerts need attention for YYYY-MM-DD` when one of these is true (each line appears in the body):

- The digest for that date has not completed. Look at `digest_run` and `delivery` (below) and the Worker logs. The 12:00 retry already ran by then.
- More than 5 deliveries failed, and more than 5 percent of the attempts failed.
- The newest job was first seen over 30 hours ago. The scraper has probably stopped inserting jobs, or `first_seen_at` is no longer being set.

No email means all three checks passed. The watchdog does nothing while sending is off. If `ALERTS_FOUNDER_EMAIL` is unset, it logs `Watchdog skipped because the founder address is unset` and sends nothing. A separate alert goes to the same address when more than 20 sign-ups are pending in an hour (possible abuse).

### Reading digest runs and deliveries

```sql
-- Latest runs
select run_date, cutoff_at, started_at, completed_at, sent, skipped, failed
from h1b_alerts.digest_run order by run_date desc limit 8;

-- A run's breakdown
select status, count(*) from h1b_alerts.delivery
where run_id = (select id from h1b_alerts.digest_run where run_date = '2026-12-21')
group by status;

-- Failures and unknown outcomes
select d.status, d.error, d.claimed_at, d.finished_at
from h1b_alerts.delivery d
where d.status in ('failed', 'unknown')
order by d.claimed_at desc limit 50;

-- Subscribers and alerts
select s.status, count(*) from h1b_alerts.subscriber s group by 1;
select a.kind, a.value, count(*) from h1b_alerts.alert a where a.status = 'active' group by 1, 2 order by 3 desc;
```

Delivery states: `queued` (waiting for a run), `sending` (claimed, then marked unknown if still outstanding after 10 minutes), `sent`, `skipped` (no matching new jobs, or the alert's page is gone; the cutoff still advances), `failed`, `unknown` (the provider may have accepted it; it is not retried, to avoid a double send). A subscriber receives at most one email per run.

### Run budget and limits

- A digest run stops starting new work after 9 minutes. Anything still `queued` is picked up by the 12:00 retry, which never double-sends.
- Validate the current account limits. Each sent digest requires a final consent check, a provider call and a delivery update in addition to the shared reads and claims. The preview uses a conservative 1,000-subrequest budget. Check real latency and quotas before growing enrollment.

### Purge rules

Run hourly, deleting:

- Pending alerts whose creation and latest confirmation email are both more than 7 days old (the confirm link has expired).
- Never-confirmed subscribers older than 7 days with no remaining non-removed alert.
- Unsubscribed subscribers 30 days after they unsubscribed. Their delivery rows go with them.
- Rate-limit counters older than 2 days.

`h1b_alerts.suppression` rows (bounces and complaints) are never purged, so a bounced address cannot be signed up again.

### Bounces and complaints

Cloudflare posts message events to the `h1b-email-events` queue. A terminal `message.bounced` (a permanent failure, or retries exhausted) or a `message.complained` adds the address to `h1b_alerts.suppression` and stops mail to it. Soft failures (`message.deferred`) are ignored. Events that cannot be processed retry up to `max_retries` and then land in `h1b-email-events-dlq`. Look there first if suppressions stop appearing. Check suppressions:

```sql
select reason, count(*) from h1b_alerts.suppression group by 1;
select * from h1b_alerts.suppression order by created_at desc limit 20;
```

Keep complaints below 0.1 percent. A rise means the content or the sign-up flow needs attention.

### Content rule

Every email is transactional only: confirmation, digest of jobs the subscriber asked for, and owner notices. No promotions, sponsored listings, referrals or affiliate links. Each email carries the postal address `70 N Gould St, Sheridan, WY 82801`. Digests include an unsubscribe link and the one-click `List-Unsubscribe` headers.
