# H1B Cap Exempt Jobs

[h1bcapexemptjobs.com](https://h1bcapexemptjobs.com)

A job board for people who need H-1B sponsorship and want to avoid the annual lottery. Universities, research hospitals, and nonprofits can be exempt from the H-1B cap, which lets them sponsor visas year-round. This site collects their open positions in one place.

## Features

- **Jobs** (`/`): the newest openings at cap-exempt employers. Filter by location, employer, skills, department, and date posted, or search by title, employer, skill, location, or department.
- **Companies** (`/companies`): each employer's H-1B approvals, exemption details, commonly sponsored roles, careers page, and number of open jobs.
- **Landing pages** (`/jobs/research`, `/jobs/in/ohio`, `/jobs/at/yale-university`): one page per field, state, and employer, with every matching job from the last 30 days.
- **Shareable employer links**: `/?org=Stanford+University&range=30d` opens the jobs page already filtered. `range` can be `24h`, `7d`, or `30d`.

## Tech stack

- Next.js 16 (App Router), React 19, and TypeScript
- Tailwind CSS 4 and Radix UI
- Supabase (PostgreSQL)
- Cloudflare Workers, through OpenNext

## Local development

You need Node 22.18 or newer, and a Supabase project with the `job` and `company` tables.

1. Run `npm install`.
2. Create `.env.local`:

   ```
   SUPABASE_URL=<your-supabase-url>
   SUPABASE_ANON_KEY=<your-supabase-anon-key>
   NEXT_PUBLIC_SITE_URL=<your-site-url>
   NEXT_PUBLIC_CF_BEACON_TOKEN=<optional, for Cloudflare Web Analytics>
   ```

3. Run `npm run dev` and open http://localhost:3000.

`NEXT_PUBLIC_SITE_URL` is built into page metadata and the sitemap, so it must be the production URL when you deploy.

To run `npm run revalidate` or `npm run deploy`, also create `.dev.vars`:

```
REVALIDATE_SECRET=<same value as the Cloudflare Worker secret>
```

The scripts read both files. If a variable is set in more than one place, your shell wins, then `.dev.vars`, then `.env.local`. Neither file is committed.

Email alerts use the Cloudflare `EMAIL` binding and hourly cron (`0 * * * *`) in `wrangler.jsonc`. Digests run Mondays and Thursdays at 11:00 UTC, with a retry at 12:00 and a watchdog check at 13:00. Leave `ALERTS_SENDING_ENABLED` unset or set it to `false` in `.dev.vars` to keep local sending off.

### Email alerts

Visitors can sign up on any job page for a Monday and Thursday email of new matching jobs, with double opt-in and one-click unsubscribe. Everything runs in the site's Worker (route handlers, an hourly `scheduled` handler and a queue consumer for bounces), with state in the `h1b_alerts` Postgres schema. Emails are transactional only.

| Variable | Kind | Purpose |
|---|---|---|
| `SUPABASE_URL` | Worker secret | Supabase project URL for the cron, queue and sign-up handlers (also needed at build time for the site) |
| `SUPABASE_ANON_KEY` | Worker secret | Reads new jobs for digests |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret | Calls the alerts functions |
| `ALERTS_TOKEN_SECRET` | Worker secret | Signs manage and unsubscribe links (`openssl rand -base64 32`) |
| `TURNSTILE_SECRET_KEY` | Worker secret | Verifies the sign-up widget |
| `ALERTS_FOUNDER_EMAIL` | Worker secret | Receives the watchdog and busy-signup alerts |
| `ALERTS_REPLY_TO` | Worker secret, optional | Reply-To on emails |
| `ALERTS_SIGNUP_MODE` | Worker secret | `closed`, `pilot` or `public`. Missing or invalid settings block signup and mail. |
| `ALERTS_PILOT_EMAILS` | Worker secret | Comma-separated controlled inboxes required for pilot mode |
| `ALERTS_HEARTBEAT_URL` | Worker secret | Independent monitor for hourly health pings |
| `NEXT_PUBLIC_ALERTS_PATHS` | Build time, optional | Comma-separated exact paths for limited button placement |
| `ALERTS_SENDING_ENABLED` | Worker secret | Kill switch. Nothing is emailed unless it is `true` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Build time | Turnstile site key |
| `NEXT_PUBLIC_ALERTS_ENABLED` | Build time | Launch flag. The sign-up button shows only when it is `true` |

Use `npm run alerts:preview`, `npm run alerts:test` and `npm run alerts:check` for [offline validation](docs/email-alerts-checks.md). Follow the [owner runbook](docs/email-alerts-runbook.md) for migration, private pilot, rollout and rollback.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm test` | Runs the unit tests |
| `npm run lint` | Runs ESLint |
| `npm run ui:check -- <url>` | Checks every page's layout and accessibility at six widths, in Chrome |
| `npm run preview` | Builds and runs the Cloudflare version locally |
| `npm run deploy` | Builds, deploys to Cloudflare, then runs `revalidate` |
| `npm run revalidate` | Refreshes the live pages and checks them against Supabase |
| `npm run check:orgs` | Lists companies that match no jobs, and employers that match no company |
| `npm run check:sponsored` | Checks that the sponsored listings are still open |

## Project layout

| Path | Contents |
|---|---|
| `src/app` | Pages, metadata, and the `/api/revalidate` endpoint |
| `src/components` | Page components, with shared controls in `ui/` |
| `src/lib` | Database queries, filtering, ranking, and their tests |
| `scripts` | The maintenance commands above |
| `public/logos` | Employer logos, named in the `company.logo_url` column |

Links to other sites must use `ExternalLink`, which blocks unsafe URLs such as `javascript:` and opens a new tab. ESLint enforces this.

## Deployment

```bash
npm run deploy
```

If the last step, `revalidate`, fails, **the deploy itself has already succeeded**. Run `npm run revalidate` again instead of redeploying.

## How the live site updates

`/` and `/companies` are cached in Cloudflare KV for an hour, and the landing pages and sitemap for a day, so a change in Supabase doesn't appear straight away. Three things refresh them:

1. **The scraper**, which lives in a separate repo (`cloudflare-worker-scraper`). It calls `POST /api/revalidate` after saving jobs, including on its nightly 03:00 UTC run.
2. **The cache time limit**, as a fallback if the scraper's call fails.
3. **`npm run revalidate`**, by hand. Use it after editing the `company` table, which the scraper doesn't write to, or when something looks out of date.

`npm run revalidate` clears the cache, then compares the live company count and newest job date with Supabase. It fails if they still differ. If the cache clears but the pages don't change, check the `NEXT_INC_CACHE_KV` and `NEXT_TAG_CACHE_D1` bindings in `wrangler.jsonc`: a wrong name turns caching off without an error.

## How landing pages work

Pages come from the job data, so there is no list to maintain. `src/lib/landingPages.ts` holds the rules:

- **25 or more jobs** in the last 30 days: linked from the home page and in the sitemap.
- **10 to 24 jobs**: works if visited, but isn't linked from those lists.
- **Fewer than 10 jobs**: also works, but asks search engines not to index it.
- **No jobs**: returns a 404.

Facilities and "Other" get no field page. Unlike the home page, these pages read every job from the last 30 days, not only the newest 1,000. Sponsored listings don't appear on them.

## Counting Apply clicks

Each Apply click on a job sends an empty request to `/api/apply-click/<page>`, such as `/api/apply-click/jobs/research` or `/api/apply-click/home`. To see the totals, look up those paths in Cloudflare's traffic analytics for the domain, which keeps about 30 days. The numbers are estimates because Cloudflare samples requests. Sponsored listings and the companies page aren't counted.

## How jobs are ordered

The newest jobs come first, but each extra job from the same employer or department is ranked as if it were slightly older. This stops one employer's latest batch from filling the first page. See `src/lib/jobRanking.ts`.

Jobs that match filters a visitor has used before also move up. Those preferences stay in the visitor's browser (local storage key `h1b:affinity:v1`), lose half their weight every two weeks, and never include search text.

## How open job counts work

Each company card shows jobs posted in the last 30 days and the last 7 days.

- **Counts cover the newest 1,000 jobs only**, the same ones the jobs page loads, so a card never promises more jobs than its link shows. In December 2026 those 1,000 jobs went back about three weeks. An employer can therefore be hiring and still show "No recent openings in our feed".
- **Employers are matched by name.** Nothing in the database links `company.name` to `job.org`, so `src/lib/orgName.ts` evens out differences in case, punctuation, and spacing. Other spelling differences leave a company with no jobs and no error. Run `npm run check:orgs` to find them.
- **Small mismatches are normal.** The two pages refresh separately, up to an hour apart, so a count can differ briefly.
- **Dates use US Pacific time.** The server works out today's date (`src/lib/today.ts`) and sends it with the home page, so "New" labels (posted today or yesterday) and date filters are the same for every visitor. They can update a little late after midnight, until the cached page refreshes.
