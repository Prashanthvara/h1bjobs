-- Apply with signup closed, between scheduled runs. Existing active alerts and links survive.
alter table h1b_alerts.alert
  drop constraint alert_kind_check,
  add constraint alert_kind_check check (kind in ('all','field','state','employer','field_state')),
  add column confirmed_copy_version smallint,
  add column next_attempt_at timestamptz,
  add column attempts integer not null default 0,
  add column confirmation_state text not null default 'queued'
    check (confirmation_state in ('queued','reserved','sending','sent','retry','unknown','failed')),
  add column review_hash text,
  add column review_until timestamptz;

update h1b_alerts.alert set confirmation_state = 'sent'
  where confirm_sent_at is not null or status = 'active';
create unique index alert_review_key on h1b_alerts.alert(review_hash) where review_hash is not null;
create index alert_due_idx on h1b_alerts.alert(next_attempt_at,created_at)
  where status = 'pending';

-- Keep old links usable while the replacement is in flight. No raw bearer tokens.
create table h1b_alerts.confirmation (
  token_hash text primary key,
  alert_id uuid not null references h1b_alerts.alert on delete cascade,
  started_at timestamptz not null,
  outcome text not null default 'sending'
    check (outcome in ('sending','sent','retry','unknown','failed'))
);
create index confirmation_alert_idx on h1b_alerts.confirmation(alert_id);
alter table h1b_alerts.confirmation enable row level security;
revoke all on h1b_alerts.confirmation from public, anon, authenticated;

-- Serialize per-address decisions under the subscriber lock, including hourly recovery.
create function h1b_alerts.reserve_confirmation(p_id uuid, p_email text, p_now timestamptz)
returns boolean language plpgsql set search_path = '' set timezone = 'UTC' as $$
declare
  v_day timestamptz := date_trunc('day', p_now);
begin
  insert into h1b_alerts.rate_limit(key,window_start,count)
    values ('confirm:' || p_email,v_day,1) on conflict do nothing;
  if not found then
    update h1b_alerts.alert set next_attempt_at = v_day + interval '1 day' where id = p_id;
    return false;
  end if;
  insert into h1b_alerts.rate_limit as r(key,window_start,count)
    values ('site:confirmations',v_day,1)
    on conflict (key,window_start) do update set count = r.count+1 where r.count < 100;
  if not found then
    delete from h1b_alerts.rate_limit where key = 'confirm:' || p_email and window_start = v_day;
    update h1b_alerts.alert set next_attempt_at = v_day + interval '1 day' where id = p_id;
    return false;
  end if;
  update h1b_alerts.alert set confirmation_state = 'reserved',
    next_attempt_at = p_now + interval '10 minutes' where id = p_id;
  return true;
end;
$$;

create function public.alerts_request(
  p_email text, p_kind text, p_value text, p_label text,
  p_ip text, p_ip_range text, p_now timestamptz, p_resend boolean
) returns jsonb
  language plpgsql security definer
  set search_path = ''
  set timezone = 'UTC'
as $$
declare
  v_email extensions.citext := lower(btrim(p_email))::extensions.citext;
  v_hour timestamptz := date_trunc('hour', p_now);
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
      exit signup when v_alert.status = 'active' or not p_resend
        or v_alert.confirmation_state in ('sending','reserved')
        or v_alert.next_attempt_at > p_now
        or v_alert.attempts >= 3;
    else
      select count(*), count(*) filter (where a.status = 'pending')
        into v_total, v_pending
        from h1b_alerts.alert a
        where a.subscriber_id = v_subscriber.id and a.status <> 'removed';
      exit signup when v_total >= 5 or v_pending >= 3;
    end if;

    -- A request and its mail budget are separate. Persist even if today's slot is taken.
    insert into h1b_alerts.alert(subscriber_id,kind,value,label,created_at)
      values(v_subscriber.id,p_kind,p_value,p_label,p_now)
      on conflict(subscriber_id,kind,value) where status <> 'removed'
      do update set label = excluded.label, confirmation_state = 'queued'
      returning * into v_alert;

    v_action := case when h1b_alerts.reserve_confirmation(v_alert.id,v_email::text,p_now)
      then 'send' else 'queue' end;
  end signup;

  select count(*) into v_pending from h1b_alerts.alert
    where status = 'pending' and created_at > p_now - interval '1 hour' and created_at <= p_now;
  return jsonb_build_object('action',v_action,'pending_last_hour',v_pending,
    'alert_id',case when v_action <> 'none' then v_alert.id end,
    'subscriber_id',case when v_action <> 'none' then v_subscriber.id end);
end;
$$;

-- Preserve the original RPC signature during rollout.
create or replace function public.alerts_subscribe(
  p_email text,p_kind text,p_value text,p_label text,p_ip text,p_ip_range text,p_now timestamptz
) returns jsonb language sql security definer set search_path = '' as $$
  select public.alerts_request(p_email,p_kind,p_value,p_label,p_ip,p_ip_range,p_now,false);
$$;

create or replace function public.alerts_due_confirmations(p_limit integer,p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v_row record;
  v_batch jsonb := '[]';
begin
  -- No provider call was made before prepare_confirmation, so a lost reservation can be reclaimed.
  -- Once prepared, a crashed sender has an unknown outcome and must not be retried automatically.
  update h1b_alerts.alert set confirmation_state = 'unknown'
    where status = 'pending' and confirmation_state = 'sending' and next_attempt_at <= p_now;
  update h1b_alerts.confirmation set outcome = 'unknown'
    where outcome = 'sending' and started_at <= p_now - interval '10 minutes';
  for v_row in
    select a.id,a.label,a.confirmation_state,s.email::text as email
      from h1b_alerts.alert a join h1b_alerts.subscriber s on s.id=a.subscriber_id
      where a.status='pending' and a.confirmation_state in ('queued','retry','reserved')
        and coalesce(a.next_attempt_at,a.created_at) <= p_now
        and greatest(a.created_at,a.confirm_sent_at) >= p_now - interval '7 days'
        and s.status <> 'bounced' and not exists (
          select 1 from h1b_alerts.suppression x where x.email operator(extensions.=) s.email)
      order by a.created_at,a.id limit greatest(0,p_limit)
      for update of s,a skip locked
  loop
    if v_row.confirmation_state = 'reserved' then
      update h1b_alerts.alert set next_attempt_at = p_now + interval '10 minutes' where id=v_row.id;
    elsif not h1b_alerts.reserve_confirmation(v_row.id,v_row.email,p_now) then
      continue;
    end if;
    v_batch := v_batch || jsonb_build_array(jsonb_build_object(
      'alert_id',v_row.id,'email',v_row.email,'label',v_row.label));
  end loop;
  return v_batch;
end;
$$;

create function public.alerts_prepare_confirmation(p_alert_id uuid,p_token_hash text,p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update h1b_alerts.alert a set confirmation_state='sending',attempts=attempts+1,
    next_attempt_at=p_now+interval '10 minutes'
    from h1b_alerts.subscriber s
    where a.id=p_alert_id and a.status='pending' and a.confirmation_state='reserved'
      and a.next_attempt_at > p_now and a.subscriber_id=s.id and s.status <> 'bounced'
      and not exists(select 1 from h1b_alerts.suppression x where x.email operator(extensions.=) s.email);
  if not found then return '{"ok":false}'; end if;
  insert into h1b_alerts.confirmation(token_hash,alert_id,started_at) values(p_token_hash,p_alert_id,p_now);
  return '{"ok":true}';
end;
$$;

create function public.alerts_finish_confirmation(p_alert_id uuid,p_token_hash text,p_outcome text,p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v_started timestamptz;
  v_attempts int;
  v_email text;
begin
  select a.attempts,s.email::text into v_attempts,v_email from h1b_alerts.alert a
    join h1b_alerts.subscriber s on s.id=a.subscriber_id
    where a.id=p_alert_id and a.status='pending' and a.confirmation_state='sending' for update of a;
  if not found then return '{"ok":false}'; end if;
  if p_outcome = 'retry' and v_attempts >= 3 then p_outcome := 'failed'; end if;
  update h1b_alerts.confirmation set outcome=p_outcome
    where alert_id=p_alert_id and token_hash=p_token_hash and outcome='sending'
    returning started_at into v_started;
  if not found then return '{"ok":false}'; end if;
  if p_outcome='retry' then
    -- The provider explicitly declined this attempt. Keep the site cap but release the address slot.
    delete from h1b_alerts.rate_limit where key='confirm:' || v_email
      and window_start=date_trunc('day',v_started);
  end if;
  update h1b_alerts.alert set confirmation_state=p_outcome,
    next_attempt_at=p_now+case when p_outcome='retry' then interval '5 minutes' * v_attempts
      else interval '1 minute' end,
    confirm_sent_at=case when p_outcome in ('sent','unknown') then p_now else confirm_sent_at end
    where id=p_alert_id;
  return '{"ok":true}';
end;
$$;

create function h1b_alerts.pending_token(p_hash text,p_now timestamptz)
returns setof h1b_alerts.alert language sql stable set search_path = '' as $$
  select a.* from h1b_alerts.alert a where a.status='pending' and (
    (a.confirm_token_hash=p_hash and a.confirm_expires_at>p_now)
    or a.id=(select c.alert_id from h1b_alerts.confirmation c
      where c.token_hash=p_hash and c.outcome in ('sending','sent','unknown')
        and c.started_at>p_now-interval '7 days'));
$$;

create function public.alerts_preview_confirmation(p_token_hash text,p_now timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('label',label) from h1b_alerts.pending_token(p_token_hash,p_now);
$$;

-- Only the POST that consumed a live link may issue a ten-minute review session.
create function public.alerts_activate(p_token_hash text,p_review_hash text,p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_alert h1b_alerts.alert;
begin
  select s.id into v_id from h1b_alerts.subscriber s
    join h1b_alerts.pending_token(p_token_hash,p_now) a on a.subscriber_id=s.id
    where s.status <> 'bounced' and not exists (
      select 1 from h1b_alerts.suppression x where x.email operator(extensions.=) s.email)
    for update of s;
  if not found then return '{"ok":false}'; end if;
  update h1b_alerts.alert set status='active',confirmed_at=p_now,confirmed_copy_version=2,
    last_cutoff_at=p_now-interval '4 days',review_hash=p_review_hash,review_until=p_now+interval '10 minutes',
    confirm_token_hash=null,confirm_expires_at=null
    where subscriber_id=v_id and status='pending'
      and id=(select id from h1b_alerts.pending_token(p_token_hash,p_now))
    returning * into v_alert;
  if not found then return '{"ok":false}'; end if;
  update h1b_alerts.subscriber set status='active',unsubscribed_at=null where id=v_id;
  return jsonb_build_object('ok',true,'kind',v_alert.kind,'value',v_alert.value,'label',v_alert.label);
end;
$$;

create function public.alerts_review(p_review_hash text,p_now timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind',a.kind,'value',a.value,'label',a.label,'pending',coalesce((
    select jsonb_agg(jsonb_build_object('id',b.id,'label',b.label) order by b.created_at)
      from h1b_alerts.alert b where b.subscriber_id=a.subscriber_id and b.status='pending'
        and b.created_at<=a.confirmed_at),'[]'::jsonb))
  from h1b_alerts.alert a where a.status='active' and a.review_hash=p_review_hash and a.review_until>p_now;
$$;

create function public.alerts_approve(p_review_hash text,p_alert_id uuid,p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select s.id into v_id from h1b_alerts.subscriber s join h1b_alerts.alert a on a.subscriber_id=s.id
    where a.review_hash=p_review_hash and a.review_until>p_now and a.status='active' and s.status='active'
      and not exists(select 1 from h1b_alerts.suppression x where x.email operator(extensions.=) s.email)
    for update of s,a;
  if not found then return '{"ok":false}'; end if;
  update h1b_alerts.alert set status='active',confirmed_at=p_now,confirmed_copy_version=2,
    last_cutoff_at=p_now-interval '4 days',confirm_token_hash=null,confirm_expires_at=null
    where subscriber_id=v_id and id=p_alert_id and status='pending'
      and created_at <= (select confirmed_at from h1b_alerts.alert where review_hash=p_review_hash);
  return jsonb_build_object('ok',found);
end;
$$;

-- Freeze eligible alert IDs when a run is created. A later confirmation must keep its first window.
alter table h1b_alerts.delivery add column alert_ids uuid[];
create or replace function public.alerts_start_run(p_run_date date, p_now timestamptz)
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
    insert into h1b_alerts.delivery (run_id, subscriber_id, alert_ids)
      select v_run.id, s.id, array(select id from h1b_alerts.alert a
        where a.subscriber_id=s.id and a.status='active') from h1b_alerts.subscriber s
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

create or replace function public.alerts_claim_deliveries(p_run_id uuid, p_limit integer, p_now timestamptz)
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
      select d.id, d.subscriber_id, d.alert_ids from h1b_alerts.delivery d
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
            and a.id=any(c.alert_ids)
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

create or replace function public.alerts_finish_delivery(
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
      where subscriber_id = v_subscriber_id and status = 'active'
        and id in (select unnest(alert_ids) from h1b_alerts.delivery where id=p_delivery_id);
  end if;
  return '{"ok":true}'::jsonb;
end;
$$;

-- Recheck immediately before handoff, not just at batch claim. If even one scope
-- changed, defer the subscriber without moving any of their cutoffs.
create function public.alerts_can_send(p_delivery_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok',exists(
    select 1 from h1b_alerts.delivery d join h1b_alerts.subscriber s on s.id=d.subscriber_id
    where d.id=p_delivery_id and d.status='sending' and s.status='active'
      and cardinality(d.alert_ids)>0
      and not exists (select 1 from h1b_alerts.suppression x where x.email operator(extensions.=) s.email)
      and cardinality(d.alert_ids)=(select count(*) from h1b_alerts.alert a
        where a.id=any(d.alert_ids) and a.subscriber_id=s.id and a.status='active')));
$$;

create function public.alerts_readiness()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version',2,
    'overdue',(select count(*) from h1b_alerts.alert where status='pending'
      and confirmation_state in ('queued','reserved','retry','sending')
      and coalesce(next_attempt_at,created_at)<now()-interval '2 hours'),
    'unknown',(select count(*) from h1b_alerts.confirmation
      where outcome in ('unknown','failed') and started_at>now()-interval '24 hours'),
    'complaints',(select count(*) from h1b_alerts.suppression
      where reason='complaint' and created_at>now()-interval '24 hours'));
$$;

-- Supabase grants execute on new public functions by default. Restrict every new entry point.
do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.alerts_request(text,text,text,text,text,text,timestamptz,boolean)'::regprocedure,
    'public.alerts_prepare_confirmation(uuid,text,timestamptz)'::regprocedure,
    'public.alerts_finish_confirmation(uuid,text,text,timestamptz)'::regprocedure,
    'public.alerts_preview_confirmation(text,timestamptz)'::regprocedure,
    'public.alerts_activate(text,text,timestamptz)'::regprocedure,
    'public.alerts_review(text,timestamptz)'::regprocedure,
    'public.alerts_approve(text,uuid,timestamptz)'::regprocedure,
    'public.alerts_can_send(uuid)'::regprocedure,
    'public.alerts_readiness()'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
end;
$$;

-- Legacy senders must release the new reservation when recording success.
create or replace function public.alerts_mark_confirm_sent(p_alert_id uuid, p_token_hash text, p_now timestamptz)
returns jsonb
  language plpgsql security definer
  set search_path = ''
  set timezone = 'UTC'
as $$
begin
  update h1b_alerts.alert
    set confirm_token_hash = p_token_hash, confirm_expires_at = p_now + interval '7 days',
        confirm_sent_at = p_now, confirmation_state = 'sent'
    where id = p_alert_id and status = 'pending';
  return jsonb_build_object('ok', found);
end;
$$;
