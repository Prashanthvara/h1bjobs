-- Keep subscriber data outside the exposed schemas. Only the public RPCs
-- below need to be reachable through PostgREST.
create extension if not exists citext with schema extensions;
create schema if not exists h1b_alerts;

create table h1b_alerts.subscriber (
  id               uuid              primary key default gen_random_uuid(),
  email            extensions.citext not null unique,
  status           text              not null default 'active',
  created_at       timestamptz       not null default now(),
  unsubscribed_at  timestamptz,
  last_sent_at     timestamptz,
  constraint subscriber_status_check check (status in ('active', 'unsubscribed', 'bounced'))
);

create table h1b_alerts.alert (
  id                  uuid        primary key default gen_random_uuid(),
  subscriber_id       uuid        not null references h1b_alerts.subscriber (id) on delete cascade,
  kind                text        not null,
  value               text        not null,
  label               text        not null,
  status              text        not null default 'pending',
  confirm_token_hash  text        unique,
  confirm_expires_at  timestamptz,
  confirm_sent_at     timestamptz,
  created_at          timestamptz not null default now(),
  confirmed_at        timestamptz,
  last_cutoff_at      timestamptz,
  constraint alert_kind_check check (kind in ('all', 'field', 'state', 'employer')),
  constraint alert_status_check check (status in ('pending', 'active', 'removed'))
);

create unique index alert_identity_key on h1b_alerts.alert (subscriber_id, kind, value)
  where status <> 'removed';
create index alert_subscriber_idx on h1b_alerts.alert (subscriber_id);
create index alert_pending_idx on h1b_alerts.alert (created_at) where status = 'pending';
create index alert_unsent_idx on h1b_alerts.alert (created_at, id)
  where status = 'pending' and confirm_sent_at is null;

create table h1b_alerts.digest_run (
  id            uuid        primary key default gen_random_uuid(),
  run_date      date        not null unique,
  cutoff_at     timestamptz not null,
  started_at    timestamptz not null default now(),
  completed_at  timestamptz,
  sent          integer     not null default 0,
  skipped       integer     not null default 0,
  failed        integer     not null default 0
);

create table h1b_alerts.delivery (
  id             uuid    primary key default gen_random_uuid(),
  run_id         uuid    not null references h1b_alerts.digest_run (id),
  subscriber_id  uuid    not null references h1b_alerts.subscriber (id) on delete cascade,
  status         text    not null default 'queued',
  job_count      integer not null default 0,
  message_id     text,
  error          text,
  claimed_at     timestamptz,
  finished_at    timestamptz,
  unique (run_id, subscriber_id),
  constraint delivery_status_check
    check (status in ('queued', 'sending', 'sent', 'skipped', 'failed', 'unknown'))
);

create index delivery_queue_idx on h1b_alerts.delivery (run_id, id) where status = 'queued';
create index delivery_sending_idx on h1b_alerts.delivery (run_id, claimed_at) where status = 'sending';
create index delivery_subscriber_idx on h1b_alerts.delivery (subscriber_id);

create table h1b_alerts.suppression (
  email       extensions.citext primary key,
  reason      text              not null,
  created_at  timestamptz       not null default now(),
  constraint suppression_reason_check check (reason in ('bounce', 'complaint'))
);

create table h1b_alerts.rate_limit (
  key           text        not null,
  window_start  timestamptz not null,
  count         integer     not null default 0 check (count >= 0),
  primary key (key, window_start)
);

create index rate_limit_window_start_idx on h1b_alerts.rate_limit (window_start);

alter table h1b_alerts.subscriber  enable row level security;
alter table h1b_alerts.alert       enable row level security;
alter table h1b_alerts.digest_run  enable row level security;
alter table h1b_alerts.delivery    enable row level security;
alter table h1b_alerts.suppression enable row level security;
alter table h1b_alerts.rate_limit  enable row level security;

revoke all on schema h1b_alerts from public, anon, authenticated;
revoke all on all tables in schema h1b_alerts from public, anon, authenticated;

-- The empty search path also hides citext's equality operator. Qualify it
-- explicitly on both lookups and joins to keep comparisons case-insensitive.
create function public.alerts_subscribe(
  p_email text, p_kind text, p_value text, p_label text,
  p_ip text, p_ip_range text, p_now timestamptz
) returns jsonb
  language plpgsql security definer
  set search_path = ''
  set timezone = 'UTC'
as $$
declare
  v_email extensions.citext := lower(btrim(p_email))::extensions.citext;
  v_hour timestamptz := date_trunc('hour', p_now);
  v_day timestamptz := date_trunc('day', p_now);
  v_key text;
  v_limit integer;
  v_count integer;
  v_subscriber h1b_alerts.subscriber%rowtype;
  v_alert h1b_alerts.alert%rowtype;
  v_total integer;
  v_pending integer;
  v_action text := 'none';
begin
  -- Exit to a common result so even a refused request reports pending volume.
  <<signup>>
  begin
    for v_key, v_limit in
      values ('ip:' || p_ip, 5), ('range:' || p_ip_range, 20),
             ('domain:' || split_part(v_email::text, '@', 2), 30)
    loop
      insert into h1b_alerts.rate_limit as r (key, window_start, count)
        values (v_key, v_hour, 1)
        on conflict (key, window_start) do update set count = r.count + 1
        returning count into v_count;
      exit signup when v_count > v_limit;
    end loop;

    exit signup when exists (
      select 1 from h1b_alerts.suppression x where x.email operator(extensions.=) v_email
    );

    -- Serialize changes to this subscriber, including the two alert caps.
    insert into h1b_alerts.subscriber (email, created_at) values (v_email, p_now)
      on conflict (email) do nothing;
    select * into v_subscriber from h1b_alerts.subscriber s
      where s.email operator(extensions.=) v_email for update;
    exit signup when not found or v_subscriber.status = 'bounced';

    select * into v_alert from h1b_alerts.alert a
      where a.subscriber_id = v_subscriber.id and a.kind = p_kind
        and a.value = p_value and a.status <> 'removed'
      for update;
    if found then
      exit signup when v_alert.status = 'active';
    else
      select count(*), count(*) filter (where a.status = 'pending')
        into v_total, v_pending
        from h1b_alerts.alert a
        where a.subscriber_id = v_subscriber.id and a.status <> 'removed';
      exit signup when v_total >= 5 or v_pending >= 3;
    end if;

    insert into h1b_alerts.rate_limit as r (key, window_start, count)
      values ('confirm:' || v_email::text, v_day, 1)
      on conflict (key, window_start) do update set count = r.count + 1
      returning count into v_count;
    exit signup when v_count > 1;

    insert into h1b_alerts.rate_limit as r (key, window_start, count)
      values ('site:confirmations', v_day, 1)
      on conflict (key, window_start) do update set count = r.count + 1
        where r.count < 100
      returning count into v_count;
    v_action := case when found then 'send' else 'queue' end;

    -- A repeat request can resend a pending alert without adding a row.
    -- Leave the old link usable until the replacement has actually been sent.
    insert into h1b_alerts.alert (subscriber_id, kind, value, label, created_at)
      values (v_subscriber.id, p_kind, p_value, p_label, p_now)
      on conflict (subscriber_id, kind, value) where status <> 'removed'
      do update set label = excluded.label, confirm_sent_at = null
      returning * into v_alert;
  end signup;

  select count(*) into v_pending from h1b_alerts.alert a
    where a.status = 'pending' and a.created_at > p_now - interval '1 hour'
      and a.created_at <= p_now;
  return jsonb_build_object(
    'action', v_action,
    'alert_id', case when v_action <> 'none' then v_alert.id end,
    'subscriber_id', case when v_action <> 'none' then v_subscriber.id end,
    'pending_last_hour', v_pending
  );
end;
$$;
revoke all on function public.alerts_subscribe(text, text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_subscribe(text, text, text, text, text, text, timestamptz) to service_role;

create function public.alerts_mark_confirm_sent(p_alert_id uuid, p_token_hash text, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
  set timezone = 'UTC'
as $$
begin
  update h1b_alerts.alert
    set confirm_token_hash = p_token_hash, confirm_expires_at = p_now + interval '7 days',
        confirm_sent_at = p_now
    where id = p_alert_id and status = 'pending';
  return jsonb_build_object('ok', found);
end;
$$;
revoke all on function public.alerts_mark_confirm_sent(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_mark_confirm_sent(uuid, text, timestamptz) to service_role;

create function public.alerts_due_confirmations(p_limit integer, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
  set timezone = 'UTC'
as $$
declare
  v_day timestamptz := date_trunc('day', p_now);
  v_available integer;
  v_batch jsonb := '[]'::jsonb;
  v_row record;
begin
  -- Share the daily reservation with immediate sends. Skip subscribers
  -- locked by a concurrent sign-up instead of waiting while holding this row.
  insert into h1b_alerts.rate_limit (key, window_start, count)
    values ('site:confirmations', v_day, 0) on conflict (key, window_start) do nothing;
  select least(100 - r.count, greatest(0, p_limit)) into v_available
    from h1b_alerts.rate_limit r
    where r.key = 'site:confirmations' and r.window_start = v_day for update;
  if v_available <= 0 then
    return v_batch;
  end if;

  for v_row in
    select a.id, s.email::text as email, a.label
    from h1b_alerts.alert a
    join h1b_alerts.subscriber s on s.id = a.subscriber_id
    where a.status = 'pending' and a.confirm_sent_at is null
      and s.status <> 'bounced'
      and not exists (select 1 from h1b_alerts.suppression x
                      where x.email operator(extensions.=) s.email)
      and not exists (select 1 from h1b_alerts.rate_limit r
                      where r.key = 'confirm:' || s.email::text and r.window_start = v_day)
    order by a.created_at, a.id
    for update of s, a skip locked
  loop
    -- Several pending alerts may belong to the same address. Reserve one
    -- before returning it, including while the caller is still sending.
    insert into h1b_alerts.rate_limit (key, window_start, count)
      values ('confirm:' || v_row.email, v_day, 1)
      on conflict (key, window_start) do nothing;
    if found then
      v_batch := v_batch || jsonb_build_array(jsonb_build_object(
        'alert_id', v_row.id, 'email', v_row.email, 'label', v_row.label
      ));
      exit when jsonb_array_length(v_batch) >= v_available;
    end if;
  end loop;

  update h1b_alerts.rate_limit set count = count + jsonb_array_length(v_batch)
    where key = 'site:confirmations' and window_start = v_day;
  return v_batch;
end;
$$;
revoke all on function public.alerts_due_confirmations(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_due_confirmations(integer, timestamptz) to service_role;

create function public.alerts_confirm(p_token_hash text, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
  set timezone = 'UTC'
as $$
declare
  v_subscriber_id uuid;
  v_alert h1b_alerts.alert%rowtype;
begin
  -- Lock the subscriber before changing the alert, as in unsubscribe.
  select s.id into v_subscriber_id
    from h1b_alerts.subscriber s
    join h1b_alerts.alert a on a.subscriber_id = s.id
    where a.confirm_token_hash = p_token_hash and s.status <> 'bounced'
      and not exists (select 1 from h1b_alerts.suppression x
                      where x.email operator(extensions.=) s.email)
    for update of s;
  if not found then
    return '{"ok":false}'::jsonb;
  end if;

  update h1b_alerts.alert
    set status = 'active', confirmed_at = p_now, last_cutoff_at = p_now - interval '4 days',
        confirm_token_hash = null, confirm_expires_at = null
    where subscriber_id = v_subscriber_id and confirm_token_hash = p_token_hash
      and status = 'pending' and confirm_expires_at > p_now
    returning * into v_alert;
  if not found then
    return '{"ok":false}'::jsonb;
  end if;

  update h1b_alerts.subscriber set status = 'active', unsubscribed_at = null
    where id = v_subscriber_id;
  return jsonb_build_object('ok', true, 'label', v_alert.label,
                            'kind', v_alert.kind, 'value', v_alert.value);
end;
$$;
revoke all on function public.alerts_confirm(text, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_confirm(text, timestamptz) to service_role;

create function public.alerts_manage_list(p_subscriber_id uuid)
returns jsonb
  language sql stable security definer
  set search_path = ''
as $$
  select jsonb_build_object(
    'email', s.email, 'status', s.status,
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'label', a.label, 'kind', a.kind, 'value', a.value, 'status', a.status
      ) order by a.created_at, a.id)
      from h1b_alerts.alert a
      where a.subscriber_id = s.id and a.status in ('active', 'pending')
    ), '[]'::jsonb)
  )
  from h1b_alerts.subscriber s where s.id = p_subscriber_id;
$$;
revoke all on function public.alerts_manage_list(uuid) from public, anon, authenticated;
grant execute on function public.alerts_manage_list(uuid) to service_role;

create function public.alerts_remove_alert(p_subscriber_id uuid, p_alert_id uuid)
returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
begin
  update h1b_alerts.alert
    set status = 'removed', confirm_token_hash = null, confirm_expires_at = null
    where id = p_alert_id and subscriber_id = p_subscriber_id and status <> 'removed';
  return jsonb_build_object('ok', found);
end;
$$;
revoke all on function public.alerts_remove_alert(uuid, uuid) from public, anon, authenticated;
grant execute on function public.alerts_remove_alert(uuid, uuid) to service_role;

create function public.alerts_unsubscribe(p_subscriber_id uuid, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
begin
  -- A repeat one-click request must not extend the retention period or
  -- undo a bounce. Also invalidate any pending re-subscription links.
  update h1b_alerts.subscriber
    set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, p_now)
    where id = p_subscriber_id and status <> 'bounced';
  update h1b_alerts.alert
    set status = 'removed', confirm_token_hash = null, confirm_expires_at = null
    where subscriber_id = p_subscriber_id and status <> 'removed';
  return '{"ok":true}'::jsonb;
end;
$$;
revoke all on function public.alerts_unsubscribe(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_unsubscribe(uuid, timestamptz) to service_role;

create function public.alerts_start_run(p_run_date date, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_run h1b_alerts.digest_run%rowtype;
begin
  insert into h1b_alerts.digest_run (run_date, cutoff_at, started_at)
    values (p_run_date, p_now, p_now)
    on conflict (run_date) do nothing
    returning * into v_run;
  if found then
    insert into h1b_alerts.delivery (run_id, subscriber_id)
      select v_run.id, s.id from h1b_alerts.subscriber s
      where s.status = 'active'
        and exists (select 1 from h1b_alerts.alert a
                    where a.subscriber_id = s.id and a.status = 'active')
        and not exists (select 1 from h1b_alerts.suppression x
                        where x.email operator(extensions.=) s.email);
  else
    select * into v_run from h1b_alerts.digest_run where run_date = p_run_date;
  end if;
  return jsonb_build_object('run_id', v_run.id, 'cutoff_at', v_run.cutoff_at,
                            'completed', v_run.completed_at is not null);
end;
$$;
revoke all on function public.alerts_start_run(date, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_start_run(date, timestamptz) to service_role;

create function public.alerts_claim_deliveries(p_run_id uuid, p_limit integer, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_batch jsonb;
  v_processed integer;
begin
  -- A timed-out sender may have handed off the message. Never retry it.
  update h1b_alerts.delivery
    set status = 'unknown', finished_at = p_now
    where run_id = p_run_id and status = 'sending'
      and claimed_at < p_now - interval '10 minutes';

  -- Check for opt-outs in the same snapshot as the claim. Only inspect
  -- the locked batch, and keep going if the whole batch opted out.
  loop
    with candidates as (
      select d.id, d.subscriber_id from h1b_alerts.delivery d
      where d.run_id = p_run_id and d.status = 'queued'
      order by d.id
      limit greatest(0, p_limit)
      for update skip locked
    ), batch as materialized (
      select c.id, s.email,
        case when s.status = 'active' and not exists (
          select 1 from h1b_alerts.suppression x where x.email operator(extensions.=) s.email
        ) then (
          select jsonb_agg(jsonb_build_object(
            'kind', a.kind, 'value', a.value, 'label', a.label, 'last_cutoff_at', a.last_cutoff_at
          ) order by a.created_at, a.id)
          from h1b_alerts.alert a where a.subscriber_id = s.id and a.status = 'active'
        ) end as alerts
      from candidates c join h1b_alerts.subscriber s on s.id = c.subscriber_id
    ), claimed as (
      update h1b_alerts.delivery d
        set status = case when b.alerts is null then 'skipped' else 'sending' end,
            claimed_at = case when b.alerts is not null then p_now end,
            finished_at = case when b.alerts is null then p_now end
        from batch b where d.id = b.id
        returning d.id, d.subscriber_id, b.email, b.alerts
    )
    select count(*), coalesce(jsonb_agg(jsonb_build_object(
      'delivery_id', c.id, 'subscriber_id', c.subscriber_id, 'email', c.email, 'alerts', c.alerts
    ) order by c.id) filter (where c.alerts is not null), '[]'::jsonb)
      into v_processed, v_batch from claimed c;
    exit when v_processed = 0 or jsonb_array_length(v_batch) > 0;
  end loop;
  return v_batch;
end;
$$;
revoke all on function public.alerts_claim_deliveries(uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_claim_deliveries(uuid, integer, timestamptz) to service_role;

create function public.alerts_finish_delivery(
  p_delivery_id uuid, p_status text, p_job_count integer,
  p_message_id text, p_error text, p_now timestamptz
) returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_subscriber_id uuid;
  v_cutoff timestamptz;
begin
  if p_status is null or p_status not in ('sent', 'skipped', 'failed', 'queued') then
    raise exception 'Invalid delivery result' using errcode = '22023';
  end if;

  -- Late or repeated callbacks cannot requeue a terminal delivery.
  update h1b_alerts.delivery d
    set status = p_status, job_count = coalesce(p_job_count, 0),
        message_id = p_message_id, error = p_error,
        claimed_at = case when p_status <> 'queued' then d.claimed_at end,
        finished_at = case when p_status <> 'queued' then p_now end
    from h1b_alerts.digest_run r
    where d.id = p_delivery_id and d.status = 'sending' and r.id = d.run_id
    returning d.subscriber_id, r.cutoff_at into v_subscriber_id, v_cutoff;
  if not found then
    return '{"ok":false}'::jsonb;
  end if;

  if p_status = 'sent' then
    update h1b_alerts.subscriber set last_sent_at = p_now where id = v_subscriber_id;
  end if;
  if p_status in ('sent', 'skipped') then
    update h1b_alerts.alert set last_cutoff_at = greatest(last_cutoff_at, v_cutoff)
      where subscriber_id = v_subscriber_id and status = 'active';
  end if;
  return '{"ok":true}'::jsonb;
end;
$$;
revoke all on function public.alerts_finish_delivery(uuid, text, integer, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_finish_delivery(uuid, text, integer, text, text, timestamptz) to service_role;

create function public.alerts_finish_run(p_run_id uuid, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_run h1b_alerts.digest_run%rowtype;
  v_completed boolean;
  v_unknown integer;
begin
  select * into v_run from h1b_alerts.digest_run where id = p_run_id for update;
  if not found then
    return null;
  end if;
  v_completed := v_run.completed_at is not null;
  if not v_completed then
    select count(*) filter (where status = 'sent'),
           count(*) filter (where status = 'skipped'),
           count(*) filter (where status = 'failed'),
           count(*) filter (where status = 'unknown'),
           count(*) filter (where status in ('queued', 'sending')) = 0
      into v_run.sent, v_run.skipped, v_run.failed, v_unknown, v_completed
      from h1b_alerts.delivery where run_id = p_run_id;
    if v_completed then
      update h1b_alerts.digest_run
        set completed_at = p_now, sent = v_run.sent, skipped = v_run.skipped, failed = v_run.failed
        where id = p_run_id;
    end if;
  else
    select count(*) into v_unknown from h1b_alerts.delivery
      where run_id = p_run_id and status = 'unknown';
  end if;
  return jsonb_build_object('completed', v_completed, 'sent', v_run.sent,
                            'skipped', v_run.skipped, 'failed', v_run.failed, 'unknown', v_unknown);
end;
$$;
revoke all on function public.alerts_finish_run(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_finish_run(uuid, timestamptz) to service_role;

create function public.alerts_run_status(p_run_date date)
returns jsonb
  language sql stable security definer
  set search_path = ''
as $$
  select jsonb_build_object('run_id', r.id, 'completed_at', r.completed_at,
                            'sent', r.sent, 'skipped', r.skipped, 'failed', r.failed,
                            'unknown', (select count(*) from h1b_alerts.delivery d
                                        where d.run_id = r.id and d.status = 'unknown'))
    from h1b_alerts.digest_run r where r.run_date = p_run_date;
$$;
revoke all on function public.alerts_run_status(date) from public, anon, authenticated;
grant execute on function public.alerts_run_status(date) to service_role;

create function public.alerts_min_cutoff(p_run_id uuid)
returns jsonb
  language sql stable security definer
  set search_path = ''
as $$
  select jsonb_build_object('min_cutoff', min(a.last_cutoff_at))
    from h1b_alerts.delivery d
    join h1b_alerts.alert a on a.subscriber_id = d.subscriber_id
    where d.run_id = p_run_id and d.status = 'queued' and a.status = 'active';
$$;
revoke all on function public.alerts_min_cutoff(uuid) from public, anon, authenticated;
grant execute on function public.alerts_min_cutoff(uuid) to service_role;

create function public.alerts_record_event(p_email text, p_type text, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_email extensions.citext := lower(btrim(p_email))::extensions.citext;
  v_subscriber_id uuid;
begin
  insert into h1b_alerts.suppression (email, reason, created_at)
    values (v_email, p_type, p_now) on conflict (email) do nothing;
  update h1b_alerts.subscriber s set status = 'bounced'
    where s.email operator(extensions.=) v_email
    returning s.id into v_subscriber_id;
  if found then
    update h1b_alerts.alert
      set status = 'removed', confirm_token_hash = null, confirm_expires_at = null
      where subscriber_id = v_subscriber_id and status <> 'removed';
  end if;
  return '{"ok":true}'::jsonb;
end;
$$;
revoke all on function public.alerts_record_event(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_record_event(text, text, timestamptz) to service_role;

create function public.alerts_purge(p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
  set timezone = 'UTC'
as $$
declare
  v_alerts integer;
  v_subscribers integer;
  v_rate_limits integer;
begin
  delete from h1b_alerts.alert
    where status = 'pending'
      and greatest(created_at, coalesce(confirm_sent_at, created_at)) < p_now - interval '7 days';
  get diagnostics v_alerts = row_count;

  delete from h1b_alerts.subscriber s
    where (s.status <> 'unsubscribed' and s.created_at < p_now - interval '7 days'
           and not exists (select 1 from h1b_alerts.alert a
                           where a.subscriber_id = s.id and a.status <> 'removed'))
       or (s.status = 'unsubscribed' and s.unsubscribed_at < p_now - interval '30 days');
  get diagnostics v_subscribers = row_count;

  delete from h1b_alerts.rate_limit where window_start < p_now - interval '2 days';
  get diagnostics v_rate_limits = row_count;
  return jsonb_build_object('alerts', v_alerts, 'subscribers', v_subscribers,
                            'rate_limits', v_rate_limits);
end;
$$;
revoke all on function public.alerts_purge(timestamptz) from public, anon, authenticated;
grant execute on function public.alerts_purge(timestamptz) to service_role;
