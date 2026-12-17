# Email alerts: owner runbook

Everything below is done by the owner, in order. Nothing here is automated, and nothing in the code base applies migrations, deploys, edits DNS or sets secrets. Replace `you@yourdomain` with your own address.

Mail is sent Monday and Thursday at 11:00 UTC, retried at 12:00, with a watchdog check at 13:00. One cron expression (`0 * * * *`) drives all of it.

## Before you start

- [ ] Branch `feat/email-alerts` is reviewed and merged.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build:cf` pass.

## 1. Confirm the Workers Paid plan

- [ ] Cloudflare dashboard, Workers & Pages, Plans. It must say Workers Paid. Email Sending, Queues and the 9-minute cron budget need it.

## 2. Ask Cloudflare about transactional use

- [ ] Open a support ticket or ask in the Email Sending onboarding: "Subscribers opt in by double opt-in to a twice-weekly digest of new job listings matching their saved alert. Each message has one-click unsubscribe (RFC 8058) and a postal address. Does this count as transactional mail under the Email Sending terms?"
- [ ] Keep the answer. If Cloudflare says no, stop here: the product has to move to a different sender.
- Every email the system sends is transactional: confirmation, digest, and an owner watchdog notice. There are no promotions, sponsors or referral links, and there must never be any.

## 3. Onboard the domain in Email Sending

- [ ] Dashboard, Email Sending (Compute, Email Service), add `h1bcapexemptjobs.com`.
- [ ] The sender is `H1B Cap-Exempt Jobs <alerts@h1bcapexemptjobs.com>`. The Worker binding is `EMAIL` (already in `wrangler.jsonc` as `send_email`).

## 4. DNS

Current state of the domain: SPF `-all`, DMARC `p=reject` with strict alignment, an empty DKIM wildcard, no MX.

- [ ] Onboarding shows the exact records to add. Add every one of them exactly as shown, with the proxy off for CNAMEs. Do not retype values from memory. They are:
  - An SPF change. Keep a single SPF record on the apex. Merge the include shown by onboarding into it, keeping the hard fail: `v=spf1 include:<value shown by onboarding> -all`. Two SPF records is an error.
  - The DKIM record(s) at `<selector>._domainkey.h1bcapexemptjobs.com` (CNAME or TXT, as shown). The empty wildcard DKIM record does not block specific selectors, but delete it if onboarding says it conflicts.
  - The bounce domain records, including `cf-bounce._domainkey.h1bcapexemptjobs.com` and the related return-path records if shown. Confirm `cf-bounce._domainkey` resolves: `dig +short TXT cf-bounce._domainkey.h1bcapexemptjobs.com`.
  - No MX is required for sending. Do not add one unless onboarding asks.
- [ ] DMARC at `_dmarc.h1bcapexemptjobs.com`. Set this now, alongside the Email Sending records, and keep `p=reject`:

  ```
  v=DMARC1; p=reject; adkim=r; aspf=r; rua=mailto:you@yourdomain
  ```

  Why reject stays: the step 10 test mail goes only to your own inboxes, so a misconfiguration shows up as a rejection there without weakening spoofing protection for the domain. Only the alignment (relaxed) and the report address change. Do not go back to strict alignment (`adkim=s; aspf=s`): the return-path domain differs from the From domain, so strict alignment may fail alignment.
- [ ] Wait for the dashboard to show the domain as verified.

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
npx wrangler secret put ALERTS_REPLY_TO         # optional, you@yourdomain. Reply-To is added only when this is set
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

Apply in this order, with the Supabase MCP or the SQL editor.

1. `supabase/migrations/20261217000000_job_first_seen_at.sql`
2. `supabase/migrations/20261217000100_h1b_alerts.sql`

- [ ] Apply the first migration outside the job-scrape window. `create index` takes a lock that blocks writes to `public.job` while the index builds, and the scraper inserts jobs. The table is small so it is brief, but do not overlap a scrape. If you want no write lock at all, run these statements one by one, outside a transaction (SQL editor with no `begin`, not the MCP `apply_migration` wrapper):

  ```sql
  alter table public.job add column if not exists first_seen_at timestamptz;
  alter table public.job alter column first_seen_at set default now();
  create index concurrently if not exists job_first_seen_at_idx
    on public.job (first_seen_at) where first_seen_at is not null;
  ```

  Existing jobs stay `NULL` on purpose. Only jobs inserted from now on get a time, so the first digest has nothing old to blast out.
- [ ] Apply the second migration. It creates the non-exposed `h1b_alerts` schema and the `public.alerts_*` RPC functions, which are executable only by `service_role`.
- [ ] Run `supabase/tests/alerts.sql`. It runs inside `begin ... rollback`, so it leaves no rows. It must finish with no assertion error. If it errors, stop and read the message; nothing was committed. Confirm afterwards:

  ```sql
  select count(*) from h1b_alerts.subscriber;   -- 0
  ```

## 8. Queue and event subscription (bounces and complaints)

- [ ] Create the queue:

  ```
  npx wrangler queues create h1b-email-events
  npx wrangler queues create h1b-email-events-dlq
  ```

- [ ] In the dashboard, Email Sending, Event subscriptions: create a subscription for `h1bcapexemptjobs.com` that sends to queue `h1b-email-events`. Select at least `cf.email.sending.message.bounced` and `cf.email.sending.message.complained`. Add other events if you like; the consumer ignores ones it does not use.
- [ ] Edit `wrangler.jsonc`: replace the commented block with

  ```jsonc
  "queues": {
  	"consumers": [{
  		"queue": "h1b-email-events",
  		"max_retries": 5,
  		"dead_letter_queue": "h1b-email-events-dlq"
  	}]
  },
  ```

  and commit it.

## 9. Deploy with sending off

- [ ] `npm run deploy` (builds, deploys, revalidates). `ALERTS_SENDING_ENABLED` must be unset and `NEXT_PUBLIC_ALERTS_ENABLED` unset, so the button is hidden and no mail can leave.
- [ ] Check the hourly trigger in the dashboard, Worker, Triggers: `0 * * * *`. Check Logs for `Alerts cron start, sending enabled: false`.
- Sign-ups made while sending is off still create pending rows and reserve daily quota. Their confirmations go out within the first hour after `ALERTS_SENDING_ENABLED=true`. Purge removes pending rows older than 7 days.

## 10. Two test cycles

Use only your own addresses (Gmail, Outlook, a .edu address, and one more of your own).

Turn sending on for the test (still no public button):

```
npx wrangler secret put ALERTS_SENDING_ENABLED     # value: true
```

While sending is on for testing, `/api/alerts/subscribe` is reachable by anyone who has a Turnstile token, because the UI flag only hides the button. Keep the test window short.

Cycle 1, confirmation:

- [ ] Build locally with the flag on and use the site, or POST directly:

  ```
  curl -sS -X POST https://h1bcapexemptjobs.com/api/alerts/subscribe \
    -H 'Content-Type: application/json' \
    -d '{"email":"you@yourdomain","kind":"all","value":"","turnstileToken":"<token>"}'
  ```

  This needs a real Turnstile token, so the easiest route is a build with `NEXT_PUBLIC_ALERTS_ENABLED=true` served locally (`npm run preview`) and the form. The reply is always `{"ok":true}`.
- [ ] A normal sign-up emails the confirmation immediately. Only sign-ups that were queued (over the daily ceiling or rate limit) wait for the next hourly run. To force that now, trigger the scheduled handler (below).
- [ ] In each inbox, open the message, "Show original", and check `dkim=pass`, `spf=pass`, `dmarc=pass`. Click the confirm link, press the confirm button on the page, then check you land on `/alerts/confirm?done=...`, the confirmation page.

Cycle 2, digest:

- [ ] A digest only includes jobs with `first_seen_at` newer than the subscriber's cutoff and `is_visa = true`. Cutoff starts four days before confirmation. If no job is new, the delivery is `skipped` and nothing is sent. To force a test, insert a test job or wait for the scraper.
- [ ] Trigger the digest at a Monday or Thursday 11:00 UTC time.

Trigger `scheduled` locally:

```
npx wrangler dev --test-scheduled
curl 'http://localhost:8787/cdn-cgi/handler/scheduled?cron=0+*+*+*+*&time=<unix ms of a Monday or Thursday 11:00 UTC>'
```

The `time` value matters, because the day and hour of `scheduledTime` choose the jobs. For example, `date -u -j -f '%Y-%m-%d %H:%M' '2026-12-21 11:00' +%s` gives seconds on macOS; multiply by 1000. Local runs need `.dev.vars` with the same secret names and keep `ALERTS_SENDING_ENABLED` unset locally unless you mean to send.

Trigger `scheduled` in production. Wrangler cannot reach production cron, so use either:

- The dashboard: Worker, Triggers, Cron Triggers, then wait for the 11:00 UTC run on a Monday or Thursday. This is the realistic test.
- Or, if it works with this OpenNext build, run `wrangler dev --remote --test-scheduled` and call the same `/cdn-cgi/handler/scheduled?time=` URL. Remote dev uses production bindings and secrets, so it really sends mail.

Check the result:

```sql
select * from h1b_alerts.digest_run order by started_at desc limit 3;
select status, count(*) from h1b_alerts.delivery
  where run_id = (select id from h1b_alerts.digest_run order by started_at desc limit 1)
  group by status;
```

- [ ] Run the cycle on two separate Monday or Thursday sends. Each must land in the inbox, not spam, with `dmarc=pass`.
- [ ] Click one-click unsubscribe in Gmail's UI (the "Unsubscribe" link at the top) and check the subscriber becomes `unsubscribed`.
- [ ] When mail passes in all inboxes for both cycles, confirm the DMARC record is still `p=reject; adkim=r; aspf=r` (step 4) and read the first `rua` reports.

## 11. Go live

- [ ] `ALERTS_SENDING_ENABLED=true` is already set from step 10. Check it: `npx wrangler secret list`.
- [ ] Set `NEXT_PUBLIC_ALERTS_ENABLED=true` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in the build environment, then rebuild and deploy: `npm run deploy`. The flag is read at build time, so changing it requires a rebuild. The button also stays hidden in a production build when the Turnstile site key is missing.
- [ ] Open a job page, check that the bell button shows, and sign up once more as a final check.

## 12. Rollback and kill switch

- Stop all email immediately, no deploy needed: `npx wrangler secret delete ALERTS_SENDING_ENABLED`, or set it to anything other than the literal `true`. The cron still runs, but nothing is emailed. Takes effect on the next hourly run.
- Hide the button: set `NEXT_PUBLIC_ALERTS_ENABLED` to `false` (or unset) and redeploy. Existing subscribers keep working (confirm, manage and unsubscribe pages and one-click unsubscribe remain available, so keep those routes live).
- Disable the cron entirely: remove `triggers.crons` from `wrangler.jsonc` and redeploy. Only do this together with the kill switch.
- Undo the database: the alerts tables are isolated and unused by the site. To remove all of it, in order: `drop schema h1b_alerts cascade;` then drop the `public.alerts_*` functions (`select proname from pg_proc where proname like 'alerts\_%'`). `public.job.first_seen_at` is harmless; leave it.
- Revert the DMARC alignment change (not the policy) only if the mail is breaking other senders on the domain.

## Operations notes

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

Delivery states: `queued` (waiting for a run), `sending` (claimed; a claim older than 10 minutes is reset), `sent`, `skipped` (no matching new jobs, or the alert's page is gone; the cutoff still advances), `failed`, `unknown` (the provider may have accepted it; it is not retried, to avoid a double send). A subscriber receives at most one email per run.

### Run budget and limits

- A digest run stops starting new work after 9 minutes. Anything still `queued` is picked up by the 12:00 retry, which never double-sends.
- Workers Paid allows 1,000 subrequests per invocation. Each send, database call and job query counts. This is fine at v1 scale. Revisit above about 1,000 subscribers (batching sends, or splitting a run over several invocations or a queue).
- Confirmation ceiling: 100 a day for the site. Over it, sign-ups are queued, not refused, and the hourly job drains them.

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

Every email is transactional only: confirmation, digest of jobs the subscriber asked for, and owner notices. No promotions, sponsored listings, referrals or affiliate links. Each email carries the postal address `70 N Gould St, Sheridan, WY 82801` and an unsubscribe link, and digests include the one-click `List-Unsubscribe` headers.
