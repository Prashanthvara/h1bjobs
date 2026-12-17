-- Run as the migration owner. Keep the fixtures and their rate windows isolated.
begin;
set local timezone = 'UTC';
set local plpgsql.check_asserts = on;

savepoint limits;
do $$
declare
  t timestamptz := '2000-01-01 10:00+00';
  result jsonb;
begin
  for i in 1..6 loop
    result := public.alerts_subscribe('ip' || i || '@example.test', 'all', '', 'All',
                                     '192.0.2.1', '192.0.2.0/24', t);
    if i <= 5 then
      assert result->>'action' = 'send', 'first five sign-ups from one IP should pass';
      assert (result->>'pending_last_hour')::int = i, 'pending count should include this sign-up';
    else
      assert result @> '{"action":"none","alert_id":null,"subscriber_id":null}'::jsonb,
             'sixth sign-up from one IP should be blocked';
    end if;
  end loop;
  result := public.alerts_subscribe('ip6@example.test', 'all', '', 'All',
                                   '192.0.2.1', '192.0.2.0/24', t + interval '1 hour');
  assert result->>'action' = 'send', 'a new UTC hour should reset the IP limit';
end;
$$;

do $$
declare
  t timestamptz := '2000-01-02 10:00+00';
  result jsonb;
begin
  for i in 1..21 loop
    result := public.alerts_subscribe('range' || i || '@example.test', 'all', '', 'All',
                                     '192.0.2.' || i, '192.0.2.0/24', t);
    assert result->>'action' = (case when i <= 20 then 'send' else 'none' end),
           'one IP range should allow twenty sign-ups per hour';
  end loop;
  for i in 1..31 loop
    result := public.alerts_subscribe('domain' || i || '@other.test', 'all', '', 'All',
                                     '2001:db8:' || i || '::1', '2001:db8:' || i || '::/64', t);
    assert result->>'action' = (case when i <= 30 then 'send' else 'none' end),
           'one domain should allow thirty sign-ups per hour';
  end loop;
end;
$$;

do $$
declare
  t timestamptz := '2000-01-03 10:00+00';
  result jsonb;
begin
  result := public.alerts_subscribe('one@example.test', 'all', '', 'All', 'ip', 'range', t);
  assert result->>'action' = 'send', 'first confirmation should be reserved immediately';
  result := public.alerts_subscribe(' ONE@example.test ', 'field', 'research', 'Research',
                                   'ip2', 'range', t + interval '2 hours');
  assert result->>'action' = 'none', 'a different alert cannot bypass the per-address day limit';
  for i in 1..3 loop
    result := public.alerts_subscribe('one@example.test', 'field', 'field-' || i, 'Field',
                                     'ip', 'range', t + i * interval '1 day');
    assert result->>'action' = (case when i < 3 then 'send' else 'none' end),
           'only three pending alerts are allowed';
  end loop;
end;
$$;

do $$
declare
  t timestamptz := '2000-01-10 10:00+00';
  result jsonb;
  token_hash text;
  first_id uuid;
begin
  for i in 1..5 loop
    result := public.alerts_subscribe('cap@example.test', 'field', 'field-' || i, 'Field',
                                     'ip', 'range', t);
    assert result->>'action' = 'send', 'five distinct alerts should fit';
    first_id := coalesce(first_id, (result->>'alert_id')::uuid);
    token_hash := repeat(i::text, 64);
    perform public.alerts_mark_confirm_sent((result->>'alert_id')::uuid, token_hash, t);
    assert public.alerts_confirm(token_hash, t)->>'ok' = 'true', 'fixture should confirm';
    t := t + interval '1 day';
  end loop;
  assert public.alerts_subscribe('cap@example.test', 'all', '', 'All', 'ip', 'range', t)
         ->>'action' = 'none', 'sixth non-removed alert should be refused';
  assert public.alerts_remove_alert(gen_random_uuid(), first_id)->>'ok' = 'false',
         'another subscriber cannot remove an alert';
  assert public.alerts_remove_alert((result->>'subscriber_id')::uuid, first_id)->>'ok' = 'true',
         'owner should be able to remove an alert';
  assert public.alerts_subscribe('cap@example.test', 'all', '', 'All', 'ip', 'range',
                                 t + interval '1 day')->>'action' = 'send',
         'removed alerts should free a slot';
end;
$$;
rollback to limits;

savepoint confirmations;
do $$
declare
  t timestamptz := '2000-02-01 10:00+00';
  result jsonb;
  batch jsonb;
begin
  insert into h1b_alerts.rate_limit (key, window_start, count)
  values ('site:confirmations', date_trunc('day', t), 99),
         ('site:confirmations', date_trunc('day', t) + interval '1 day', 99);
  result := public.alerts_subscribe('last@example.test', 'all', '', 'All', 'ip', 'range', t);
  assert result->>'action' = 'send', 'the hundredth confirmation should fit';
  perform public.alerts_mark_confirm_sent((result->>'alert_id')::uuid, repeat('a', 64), t);
  for i in 1..2 loop
    result := public.alerts_subscribe('queue' || i || '@example.test', 'all', '', 'All',
                                     'ip', 'range', t + i * interval '1 second');
    assert result->>'action' = 'queue' and result->>'alert_id' is not null,
           'over the ceiling, preserve the sign-up in the queue';
  end loop;
  assert public.alerts_due_confirmations(10, t + interval '1 hour') = '[]'::jsonb,
         'the queue must respect the daily ceiling';
  t := t + interval '1 day';
  batch := public.alerts_due_confirmations(10, t);
  assert jsonb_array_length(batch) = 1 and batch->0->>'email' = 'queue1@example.test',
         'only the oldest unsent confirmation should fit tomorrow';
  assert public.alerts_due_confirmations(10, t) = '[]'::jsonb,
         'a batch must reserve capacity before the sender reports success';
end;
$$;

do $$
declare
  t timestamptz := '2000-02-10 10:00+00';
  result jsonb;
  sid uuid;
  aid uuid;
  token_hash text := repeat('b', 64);
begin
  result := public.alerts_subscribe('confirm@example.test', 'state', 'in/ohio', 'Ohio',
                                   'ip', 'range', t);
  sid := (result->>'subscriber_id')::uuid;
  aid := (result->>'alert_id')::uuid;
  perform public.alerts_mark_confirm_sent(aid, token_hash, t);
  assert (select confirm_token_hash = token_hash and confirm_sent_at = t
                 and confirm_expires_at = t + interval '7 days'
          from h1b_alerts.alert where id = aid), 'mark should store the hash and seven-day expiry';
  assert public.alerts_confirm(token_hash, t) =
         '{"ok":true,"kind":"state","value":"in/ohio","label":"Ohio"}'::jsonb,
         'a valid token should activate exactly its alert';
  assert public.alerts_confirm(token_hash, t) = '{"ok":false}'::jsonb, 'tokens are single use';
  assert (select confirm_token_hash is null and last_cutoff_at = t - interval '4 days'
          from h1b_alerts.alert where id = aid), 'confirmation should clear the hash and seed the cutoff';
  assert public.alerts_subscribe('confirm@example.test', 'state', 'in/ohio', 'Ohio',
                                 'ip', 'range', t + interval '1 day')->>'action' = 'none',
         'an active alert must not trigger another confirmation';
  assert public.alerts_unsubscribe(sid, t)->>'ok' = 'true', 'unsubscribe should succeed';
  assert public.alerts_unsubscribe(sid, t)->>'ok' = 'true', 'repeated unsubscribe should succeed';
  assert public.alerts_unsubscribe(gen_random_uuid(), t)->>'ok' = 'true', 'missing subscriber is safe';
  assert public.alerts_manage_list(sid) @> '{"status":"unsubscribed"}'::jsonb
         and public.alerts_manage_list(sid)->'alerts' = '[]'::jsonb, 'hide removed alerts';
  t := t + interval '2 days';
  result := public.alerts_subscribe('confirm@example.test', 'state', 'in/ohio', 'Ohio',
                                   'ip', 'range', t);
  assert result->>'action' = 'send' and (result->>'subscriber_id')::uuid = sid,
         'a fresh opt-in should reuse the subscriber';
  assert public.alerts_manage_list(sid)->>'status' = 'unsubscribed', 'wait for confirmation';
  perform public.alerts_mark_confirm_sent((result->>'alert_id')::uuid, repeat('c', 64), t);
  perform public.alerts_confirm(repeat('c', 64), t);
  assert public.alerts_manage_list(sid)->>'status' = 'active', 'confirmation reactivates the subscriber';
end;
$$;

do $$
declare
  t timestamptz := '2000-02-20 10:00+00';
  result jsonb;
begin
  result := public.alerts_subscribe('expired@example.test', 'all', '', 'All', 'ip', 'range', t);
  perform public.alerts_mark_confirm_sent((result->>'alert_id')::uuid, repeat('d', 64), t);
  assert public.alerts_confirm(repeat('d', 64), t + interval '8 days') = '{"ok":false}'::jsonb,
         'expired tokens cannot activate an alert';
  perform public.alerts_record_event('BLOCKED@example.test', 'complaint', t);
  assert public.alerts_subscribe('blocked@example.test', 'all', '', 'All', 'ip', 'range', t)
         ->>'action' = 'none', 'suppression applies even before the first sign-up';
  perform public.alerts_record_event('expired@example.test', 'bounce', t);
  assert public.alerts_manage_list((result->>'subscriber_id')::uuid)->>'status' = 'bounced',
         'a bounce should disable the subscriber';
  assert public.alerts_confirm(repeat('d', 64), t) = '{"ok":false}'::jsonb,
         'a bounce invalidates even an unexpired token';
end;
$$;
rollback to confirmations;

savepoint digest;
do $$
declare
  t timestamptz := '2000-03-02 11:00+00';
  run_day date := '2000-03-02';
  started jsonb;
  rid uuid;
  sid uuid;
  subscribers uuid[] := '{}';
  first_batch jsonb;
  next_batch jsonb;
  did uuid;
  result jsonb;
begin
  for i in 1..5 loop
    insert into h1b_alerts.subscriber (email) values ('digest' || i || '@example.test')
      returning id into sid;
    subscribers := array_append(subscribers, sid);
    insert into h1b_alerts.alert (subscriber_id, kind, value, label, status, last_cutoff_at)
      values (sid, 'all', '', 'All', 'active', t - interval '4 days');
  end loop;
  started := public.alerts_start_run(run_day, t);
  rid := (started->>'run_id')::uuid;
  assert (started->>'cutoff_at')::timestamptz = t and started->>'completed' = 'false',
         'new run should capture its cutoff';
  -- Only exercise our fixtures, even if other subscribers exist in the test database.
  delete from h1b_alerts.delivery where run_id = rid and subscriber_id <> all(subscribers);
  insert into h1b_alerts.subscriber (email) values ('late@example.test') returning id into sid;
  insert into h1b_alerts.alert (subscriber_id, kind, value, label, status, last_cutoff_at)
    values (sid, 'all', '', 'All', 'active', t);
  assert public.alerts_start_run(run_day, t + interval '1 hour') = started,
         'retry should return the original run and cutoff';
  assert (select count(*) = 5 from h1b_alerts.delivery where run_id = rid),
         'retry should not enqueue late subscribers or duplicate deliveries';
  assert (public.alerts_min_cutoff(rid)->>'min_cutoff')::timestamptz = t - interval '4 days',
         'load jobs from the oldest queued cutoff';

  perform public.alerts_unsubscribe(subscribers[5], t);
  first_batch := public.alerts_claim_deliveries(rid, 1, t);
  next_batch := public.alerts_claim_deliveries(rid, 10, t);
  did := (first_batch->0->>'delivery_id')::uuid;
  sid := (first_batch->0->>'subscriber_id')::uuid;
  assert jsonb_array_length(first_batch) = 1 and jsonb_array_length(next_batch) = 3
         and not exists (select 1 from jsonb_array_elements(next_batch) b
                         where (b->>'delivery_id')::uuid = did), 'claims must be disjoint';
  assert (select status = 'skipped' from h1b_alerts.delivery
          where run_id = rid and subscriber_id = subscribers[5]), 'honor opt-outs after run creation';
  assert first_batch->0->'alerts'->0->>'label' = 'All', 'claim should include active alerts';
  assert public.alerts_finish_run(rid, t)->>'completed' = 'false', 'sending rows keep the run open';
  perform public.alerts_finish_delivery(did, 'sent', 2, 'message-1', null, t + interval '1 minute');
  assert (select last_cutoff_at = t from h1b_alerts.alert where subscriber_id = sid),
         'sent advances to the fixed run cutoff, not the finish time';
  assert (select last_sent_at = t + interval '1 minute' from h1b_alerts.subscriber where id = sid),
         'sent records the send time';

  did := (next_batch->0->>'delivery_id')::uuid;
  sid := (next_batch->0->>'subscriber_id')::uuid;
  perform public.alerts_finish_delivery(did, 'queued', 0, null, 'quota', t);
  assert (select status = 'queued' and claimed_at is null and finished_at is null
          from h1b_alerts.delivery where id = did), 'requeue should clear the claim';
  assert (public.alerts_claim_deliveries(rid, 1, t)->0->>'delivery_id')::uuid = did,
         'the retry can claim a requeued delivery';
  perform public.alerts_finish_delivery(did, 'skipped', 0, null, null, t);
  assert (select last_cutoff_at = t from h1b_alerts.alert where subscriber_id = sid),
         'skipping an empty digest advances its cutoff';
  did := (next_batch->2->>'delivery_id')::uuid;
  sid := (next_batch->2->>'subscriber_id')::uuid;
  perform public.alerts_finish_delivery(did, 'failed', 1, null, 'rejected', t);
  assert (select last_cutoff_at = t - interval '4 days' from h1b_alerts.alert where subscriber_id = sid),
         'permanent failure should preserve the cutoff';
  assert public.alerts_claim_deliveries(rid, 10, t + interval '11 minutes') = '[]'::jsonb,
         'a stale send should never be claimed again';
  assert (select status = 'unknown' from h1b_alerts.delivery
          where id = (next_batch->1->>'delivery_id')::uuid), 'stale send should become unknown';
  perform public.alerts_finish_delivery((next_batch->1->>'delivery_id')::uuid, 'queued',
                                        0, null, 'late callback', t + interval '11 minutes');
  result := public.alerts_finish_run(rid, t + interval '12 minutes');
  assert result = '{"completed":true,"sent":1,"skipped":2,"failed":1,"unknown":1}'::jsonb,
         'terminal rows finish the run even after a late retry request';
  assert (public.alerts_run_status(run_day)->>'unknown')::int = 1, 'run status should report unknown deliveries';
  assert (public.alerts_run_status(run_day)->>'completed_at')::timestamptz = t + interval '12 minutes',
         'watchdog should see the completion time';
end;
$$;
rollback to digest;

do $$
declare
  t timestamptz := '2000-04-10 10:00+00';
  old_signup jsonb;
  recent_signup jsonb;
  counts jsonb;
begin
  old_signup := public.alerts_subscribe('old@example.test', 'all', '', 'All',
                                        'ip', 'range', t - interval '8 days');
  recent_signup := public.alerts_subscribe('recent@example.test', 'all', '', 'All',
                                           'ip', 'range', t - interval '7 days');
  counts := public.alerts_purge(t);
  assert (counts->>'alerts')::int = 1 and (counts->>'subscribers')::int = 1
         and (counts->>'rate_limits')::int > 0, 'purge should report deleted rows';
  assert not exists (select 1 from h1b_alerts.alert where id = (old_signup->>'alert_id')::uuid),
         'an eight-day-old pending alert should be purged';
  assert exists (select 1 from h1b_alerts.alert where id = (recent_signup->>'alert_id')::uuid),
         'an alert exactly seven days old should survive';
end;
$$;

do $$
declare
  t timestamptz := '2000-04-20 10:00+00';
  r jsonb;
begin
  r := public.alerts_subscribe('resent@example.test', 'all', '', 'All', 'ip', 'range', t - interval '8 days');
  perform public.alerts_mark_confirm_sent((r->>'alert_id')::uuid, repeat('e', 64), t - interval '2 days');
  perform public.alerts_purge(t);
  assert exists (select 1 from h1b_alerts.alert where id = (r->>'alert_id')::uuid),
         'a pending alert created eight days ago but sent two days ago should survive purge';
end;
$$;

do $$
declare
  t timestamptz := '2000-05-10 10:00+00';
  r jsonb; a jsonb; b jsonb;
  removed_sub uuid; active_sub uuid; bounced_sub uuid;
begin
  r := public.alerts_subscribe('removedonly@example.test', 'all', '', 'All', 'ip', 'range', t - interval '8 days');
  removed_sub := (r->>'subscriber_id')::uuid;
  perform public.alerts_mark_confirm_sent((r->>'alert_id')::uuid, repeat('c', 64), t - interval '8 days');
  perform public.alerts_confirm(repeat('c', 64), t - interval '8 days');
  perform public.alerts_remove_alert(removed_sub, (r->>'alert_id')::uuid);

  a := public.alerts_subscribe('keepactive@example.test', 'all', '', 'All', 'ip', 'range', t - interval '8 days');
  active_sub := (a->>'subscriber_id')::uuid;
  perform public.alerts_mark_confirm_sent((a->>'alert_id')::uuid, repeat('d', 64), t - interval '8 days');
  perform public.alerts_confirm(repeat('d', 64), t - interval '8 days');

  b := public.alerts_subscribe('bouncedgone@example.test', 'all', '', 'All', 'ip', 'range', t - interval '8 days');
  bounced_sub := (b->>'subscriber_id')::uuid;
  perform public.alerts_record_event('bouncedgone@example.test', 'bounce', t - interval '8 days');

  perform public.alerts_purge(t);
  assert not exists (select 1 from h1b_alerts.subscriber where id = removed_sub),
         'a subscriber whose only alert was removed should be purged after seven days';
  assert exists (select 1 from h1b_alerts.subscriber where id = active_sub),
         'a subscriber with an active alert should survive purge';
  assert not exists (select 1 from h1b_alerts.subscriber where id = bounced_sub),
         'a bounced subscriber with no live alerts should be purged';
  assert exists (select 1 from h1b_alerts.suppression where email = 'bouncedgone@example.test'),
         'the suppression row should outlive the purged subscriber';
end;
$$;

set local role anon;
do $$
begin
  perform public.alerts_subscribe('anon@example.test', 'all', '', 'All', 'ip', 'range', now());
  assert false, 'anon must not be able to execute alerts_subscribe';
exception when insufficient_privilege then
  assert sqlerrm like '%alerts_subscribe%', 'permission denied should be on the RPC itself';
end;
$$;
reset role;
rollback;
