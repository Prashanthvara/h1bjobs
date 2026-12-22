# Email alert previews and readiness

Run these from the repository root. See the [owner runbook](email-alerts-runbook.md) for production setup and rollback.

## Preview mail without sending

```sh
npm run alerts:preview -- --list
npm run alerts:preview
npm run alerts:preview -- --fixture default-replay,field-state-overlap --cutoff 2026-12-21T11:00:00Z --shuffle --seed 42
npm run alerts:preview -- --no-write --simulate-load --subscribers 200 --jobs 330
npm run alerts:test
```

The [preview script](../scripts/alerts-preview.mjs) uses the actual digest and template functions, synthetic jobs, invented addresses and an in-memory sender. It writes HTML, plain text, JSON summaries and a manifest under the ignored directory `.alerts-preview/`. An empty match set produces a JSON summary only. The preview links use fake credentials. Do not use them to test real confirmation or unsubscribe.

| Fixture | Required behavior |
|---|---|
| `default-replay` | Select eight out of 330 jobs from at least six employers. Shuffling input preserves selection. |
| `single-employer-batch` | Fill all eight slots even when only one organization matches. |
| `sparse-results` | Keep only the two matching jobs. |
| `empty-window` | No message at the exact cutoff boundary. |
| `overlapping-filters` | Research gets its own section even when the broad alert was saved first. |
| `field-state-overlap` | Florida research gets five matches and general research gets the remaining four. |
| `edge-cases` | Handle unsafe URLs, long names, special characters and sub-millisecond boundaries. |

The simulation measures local rendering time, duplicate recipients and memory, then estimates elapsed time with 200 ms pacing and a conservative 1,000-subrequest budget. It excludes production database latency, network costs, other scheduled jobs and actual provider throttling. Verify Worker usage and account quotas during the pilot.

## Readiness

```sh
npm run alerts:check
npm run alerts:check -- --no-env-files --json
npm run alerts:check -- --remote
```

Local checks inspect the Worker configuration, migration files, bindings and environment settings. They read the current shell and local environment files. Missing local secrets are expected on machines used only for development. Use `--strict` to treat warnings as failures.

Remote checks read Cloudflare secret names, queue configuration, event subscriptions, domain enrollment and public DNS. With authorized Supabase credentials, they call the read-only `alerts_readiness()` function. The report must show database version 2. A skipped check means the information was unavailable. Neither a successful name check nor a local build proves the deployed runtime configuration, Turnstile hostname enrollment, actual inbox delivery or authentication alignment.
