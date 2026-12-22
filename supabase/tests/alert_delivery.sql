-- Run after the v2 migration in a disposable database.
begin;
set local timezone = 'UTC';
set local plpgsql.check_asserts = on;
do $$
declare
  t timestamptz := '2002-02-07 10:00+00';
  r jsonb;
  s uuid;
  a uuid;
  b uuid;
  d uuid;
  rid uuid;
  cutoff timestamptz;
begin
  r := public.alerts_request('owner@example.test','field_state','research/florida','research jobs in Florida','ip','range',t,false);
  a := (r->>'alert_id')::uuid;
  s := (r->>'subscriber_id')::uuid;
  assert r->>'action'='send';
  assert public.alerts_request('owner@example.test','field_state','research/florida','Research','ip','range',t,false)->>'action'='none';
  assert public.alerts_prepare_confirmation(a,'first',t)->>'ok'='true';
  assert public.alerts_prepare_confirmation(a,'duplicate',t)->>'ok'='false';
  assert public.alerts_preview_confirmation('first',t)->>'label'='research jobs in Florida';
  assert public.alerts_finish_confirmation(a,'first','retry',t)->>'ok'='true';
  assert public.alerts_preview_confirmation('first',t) is null;
  assert public.alerts_due_confirmations(5,t+interval '4 minutes')='[]'::jsonb;
  t := t + interval '1 hour';
  assert public.alerts_due_confirmations(5,t)->0->>'alert_id'=a::text;
  assert public.alerts_prepare_confirmation(a,'second',t)->>'ok'='true';
  assert public.alerts_finish_confirmation(a,'second','sent',t)->>'ok'='true';
  r := public.alerts_request('owner@example.test','all','','jobs','ip','range',t,false);
  b := (r->>'alert_id')::uuid;
  assert r->>'action'='queue' and b is not null;
  assert public.alerts_due_confirmations(5,t+interval '1 hour')='[]'::jsonb;
  assert public.alerts_activate('second','session',t)->>'ok'='true';
  assert public.alerts_activate('second','another',t)->>'ok'='false';
  assert public.alerts_preview_confirmation('second',t) is null;
  assert public.alerts_review('session',t)->'pending'->0->>'id'=b::text;
  assert public.alerts_review('session',t+interval '11 minutes') is null;
  assert public.alerts_approve('invalid',b,t)->>'ok'='false';
  assert public.alerts_approve('session',b,t+interval '11 minutes')->>'ok'='false';

  rid := (public.alerts_start_run(t::date,t)->>'run_id')::uuid;
  d := (public.alerts_claim_deliveries(rid,5,t)->0->>'delivery_id')::uuid;
  assert public.alerts_can_send(d)->>'ok'='true';
  assert public.alerts_approve('session',b,t+interval '1 minute')->>'ok'='true';
  assert public.alerts_approve('session',b,t+interval '1 minute')->>'ok'='false';
  select last_cutoff_at into cutoff from h1b_alerts.alert where id=b;
  perform public.alerts_finish_delivery(d,'sent',1,'receipt',null,t+interval '2 minutes');
  assert (select last_cutoff_at=cutoff from h1b_alerts.alert where id=b), 'late approval keeps first window';
  assert (select last_cutoff_at=t from h1b_alerts.alert where id=a);
  t := t + interval '4 days';
  rid := (public.alerts_start_run(t::date,t)->>'run_id')::uuid;
  d := (public.alerts_claim_deliveries(rid,5,t)->0->>'delivery_id')::uuid;
  perform public.alerts_remove_alert(s,a);
  assert public.alerts_can_send(d)->>'ok'='false';
  perform public.alerts_unsubscribe(s,t);
  assert public.alerts_review('session',t) is null;
  assert public.alerts_can_send(d)->>'ok'='false';

  r := public.alerts_request('retry@example.test','all','','jobs','ip','range',t,false);
  a := (r->>'alert_id')::uuid;
  assert public.alerts_prepare_confirmation(a,'old',t)->>'ok'='true';
  assert public.alerts_finish_confirmation(a,'old','sent',t)->>'ok'='true';
  r := public.alerts_request('retry@example.test','all','','jobs','ip','range',t+interval '2 minutes',true);
  assert r->>'action'='queue';
  t := t + interval '1 day';
  assert public.alerts_due_confirmations(1,t)->0->>'alert_id'=a::text;
  assert public.alerts_prepare_confirmation(a,'replacement',t)->>'ok'='true';
  assert public.alerts_due_confirmations(1,t+interval '1 hour')='[]'::jsonb;
  assert (select confirmation_state='unknown' from h1b_alerts.alert where id=a);
  assert public.alerts_activate('old','review-old',t)->>'ok'='true';
  assert public.alerts_activate('replacement','review-new',t)->>'ok'='false';

  assert not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'alerts\_%'
      and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))
  ), 'alert functions must be private';
end;
$$;
set local role service_role;
do $$ begin assert public.alerts_readiness()->>'version'='2'; end; $$;
rollback;
