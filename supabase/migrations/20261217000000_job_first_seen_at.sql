-- Existing jobs must stay NULL. Only future inserts get a first-seen time.
alter table public.job add column if not exists first_seen_at timestamptz;
alter table public.job alter column first_seen_at set default now();
create index if not exists job_first_seen_at_idx on public.job (first_seen_at) where first_seen_at is not null;
