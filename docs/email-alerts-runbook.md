# Email alerts: owner runbook

Never record credentials, live confirmation URLs or recipient addresses in this document. The original launch and pilot steps are in the `before-trim` git tag.

Mail is sent Monday and Thursday at 11:00 UTC, retried at 12:00, with a watchdog check at 13:00. One cron expression (`0 * * * *`) drives all of it.

## Services

- **Email Sending** — Sender is `H1B Cap-Exempt Jobs <alerts@h1bcapexemptjobs.com>`, Worker binding `EMAIL`. Check [sending quotas](https://developers.cloudflare.com/email-service/platform/limits/) before growing enrollment. Keep DKIM, SPF, DMARC and the Reply-To mailbox working.
- **Turnstile** — Hostnames are `h1bcapexemptjobs.com` and `www.h1bcapexemptjobs.com`. The server checks the action `alert-signup`, so keep that string exactly.
- **Bounce queue** — `h1b-email-events` with dead letters in `h1b-email-events-dlq`. The event subscription must include `message.bounced` and `message.complained`.

## Secrets and build variables

Run from the repo root. Each command prompts for the value. These are Worker secrets, not committed files.

```
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put ALERTS_TOKEN_SECRET     # value: openssl rand -base64 32   (32+ random bytes)
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put ALERTS_FOUNDER_EMAIL    # you@yourdomain, receives the watchdog and the busy-signup alert
npx wrangler secret put ALERTS_REPLY_TO         # monitored support mailbox
npx wrangler secret put ALERTS_SIGNUP_MODE      # closed or public
npx wrangler secret put ALERTS_HEARTBEAT_URL    # independent HTTPS monitor expecting an hourly POST
```

- Generate the token secret with `openssl rand -base64 32`. Store it in your password manager. Changing it later invalidates every manage link already emailed (manage tokens are 60 days) and every unsubscribe link ever sent, so treat it as permanent.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY` are also needed as Worker secrets. The site only has them at build time, and the cron and queue handlers read the Worker environment, not the build. The same values as the site's are fine. Check which secrets are already set with `npx wrangler secret list`, and only `put` the ones that are missing.
- Build-time variables (read when `npm run build:cf` runs, so put them in `.env.local` or your shell on the machine that deploys):

  ```
  NEXT_PUBLIC_TURNSTILE_SITE_KEY=<Turnstile site key>
  NEXT_PUBLIC_ALERTS_ENABLED=true  # shows the sign-up button
  ```

- `ALERTS_SENDING_ENABLED` is also a Worker secret. Nothing is emailed unless it is `true`.

## Migrations

All three files in `supabase/migrations` are applied to production. For a new one, pause sending, wait for in-flight runs to finish, and avoid the job-scrape window. First run `supabase/tests/alerts.sql` and `supabase/tests/alert_delivery.sql` as the migration owner in an isolated test database. Both roll back. Afterward, `select public.alerts_readiness();` must return version 2, or the hourly health check fails.

## Rollback

- **Broken form** — Set `ALERTS_SIGNUP_MODE=closed` immediately. Hide the button on the next build. Confirmed subscribers continue receiving alerts.
- **Wrong, duplicate or unexpected mail** — Disable `ALERTS_SENDING_ENABLED` and close signup. Account for any in-flight handoffs. Keep suppression, manage and unsubscribe running. Reconcile unknown deliveries before re-enabling. Preserve the tables and token secret.
- **Old pilot Worker** — `jobs-alerts-pilot` is still deployed so its emailed links work. It can only be rebuilt from the `before-trim` tag, and deploying it would turn its hourly email schedule back on.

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
- Validate the current account limits. Each sent digest requires a final consent check, a provider call and a delivery update in addition to the shared reads and claims. Check real latency and quotas before growing enrollment.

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
