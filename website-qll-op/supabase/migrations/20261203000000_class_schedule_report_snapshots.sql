create extension if not exists pg_cron;
create schema class_schedule_reporting;
revoke all on schema class_schedule_reporting from public, anon, authenticated, service_role;

create table class_schedule_reporting.state (
  singleton boolean primary key default true check (singleton),
  last_synced_at timestamptz,
  coverage_start date,
  last_sync_cursor timestamptz
);
insert into class_schedule_reporting.state default values;

create table class_schedule_reporting.pending (
  event_id bigint generated always as identity primary key,
  request_id bigint not null
);

create table class_schedule_reporting.shifts (
  name text primary key,
  minutes int4range not null check (not isempty(minutes) and minutes <@ int4range(0, 1440)),
  exclude using gist (minutes with &&)
);
-- Populate approved Vietnam-time minute ranges before enabling the first sync.
-- Maintain the source created_at index separately during an approved DBA window
-- so the midnight date-range read can use an index without blocking source writes.

create table class_schedule_reporting.facts (
  request_id bigint primary key,
  day date not null,
  shift text not null,
  team text not null,
  employee text not null,
  added boolean not null,
  cancelled boolean not null
);
create index class_schedule_report_facts_day on class_schedule_reporting.facts (day);

create table class_schedule_reporting.totals (
  day date not null,
  shift text not null,
  team text not null,
  employee text not null,
  requests integer not null,
  added integer not null,
  cancelled integer not null,
  primary key (day, shift, team, employee)
);

-- A transactional queue avoids skipping writes that commit out of timestamp order.
create function class_schedule_reporting.enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into class_schedule_reporting.pending (request_id) values (old.id);
  else
    insert into class_schedule_reporting.pending (request_id) values (new.id);
  end if;
  return null;
end;
$$;
revoke all on function class_schedule_reporting.enqueue() from public, anon, authenticated, service_role;

create trigger queue_class_schedule_report
after insert or update or delete on public.class_schedule_requests
for each row execute function class_schedule_reporting.enqueue();

create function class_schedule_reporting.sync() returns void
language plpgsql set search_path = '' as $$
declare
  started_at timestamptz := statement_timestamp();
  local_time timestamp := started_at at time zone 'Asia/Ho_Chi_Minh';
  slot timestamptz := date_trunc('minute', started_at);
  seal_day date := local_time::date - 1;
  closing boolean := to_char(local_time, 'HH24:MI') = '00:10';
  history_start constant date := date '2026-10-01';
  coverage date;
  total_batch integer;
begin
  if to_char(local_time, 'HH24:MI') not in ('08:30','10:00','12:00','14:00','17:00','22:00','00:10')
    or not pg_try_advisory_xact_lock(1942026, 1203) then return;
  end if;
  select coverage_start into coverage from class_schedule_reporting.state
    where singleton and (last_sync_cursor is null or last_sync_cursor < slot);
  if not found then return; end if;

  create temporary table report_batch (id bigint primary key) on commit drop;
  create temporary table report_affected (day date primary key) on commit drop;
  create temporary table report_run_ids (id bigint primary key) on commit drop;
  create temporary table report_events on commit drop as
    select event_id, request_id from class_schedule_reporting.pending;
  create index on pg_temp.report_events (request_id);
  insert into pg_temp.report_run_ids select distinct request_id from pg_temp.report_events;
  -- The first scheduled close seeds the existing report history once.
  -- Later closes reconcile only yesterday, alongside the normal change queue.
  if closing then
    insert into pg_temp.report_run_ids (id)
    select id from public.class_schedule_requests
    where created_at >= (coalesce(case when coverage is not null then seal_day end, history_start)::timestamp
                         at time zone 'Asia/Ho_Chi_Minh')
      and created_at < case when coverage is null then started_at
                           else (local_time::date::timestamp at time zone 'Asia/Ho_Chi_Minh') end
    union
    select request_id from class_schedule_reporting.facts where day = seal_day
    on conflict do nothing;
    if coverage is null then coverage := history_start; end if;
  end if;

  -- New events can be appended during the run without waiting for batch locks.
  loop
    truncate pg_temp.report_batch;
    with consumed as (
      delete from pg_temp.report_run_ids
      where id in (select id from pg_temp.report_run_ids order by id limit 500)
      returning id
    )
    insert into pg_temp.report_batch select id from consumed;
    get diagnostics total_batch = row_count;
    exit when total_batch = 0;

    delete from class_schedule_reporting.pending p using pg_temp.report_events e, pg_temp.report_batch b
    where p.event_id = e.event_id and e.request_id = b.id;

    with removed as (
      delete from class_schedule_reporting.facts f using pg_temp.report_batch b
      where f.request_id = b.id returning f.day
    )
    insert into pg_temp.report_affected select distinct day from removed on conflict do nothing;

    with copied as (
      insert into class_schedule_reporting.facts
      select r.id, local.created::date, coalesce(s.name, 'Chưa phân ca'),
        coalesce(nullif(trim(r.team), ''), 'Chưa phân nhóm'),
        coalesce(nullif(trim(r.nguoi_tao), ''), 'Chưa xác định'),
        coalesce(r.is_done, false) and not coalesce(r.is_cancelled, false), coalesce(r.is_cancelled, false)
      from pg_temp.report_batch b
      join public.class_schedule_requests r on r.id = b.id
      cross join lateral (select r.created_at at time zone 'Asia/Ho_Chi_Minh' as created) local
      left join class_schedule_reporting.shifts s
        on (extract(hour from local.created)::integer * 60 + extract(minute from local.created)::integer) <@ s.minutes
      returning day
    )
    insert into pg_temp.report_affected select distinct day from copied on conflict do nothing;
  end loop;

  delete from class_schedule_reporting.totals t using pg_temp.report_affected a where t.day = a.day;
  insert into class_schedule_reporting.totals
  select f.day, f.shift, f.team, f.employee, count(*)::integer,
         count(*) filter (where f.added)::integer, count(*) filter (where f.cancelled)::integer
  from class_schedule_reporting.facts f join pg_temp.report_affected a on a.day = f.day
  group by f.day, f.shift, f.team, f.employee;

  update class_schedule_reporting.state
  set last_synced_at = clock_timestamp(), last_sync_cursor = slot, coverage_start = coverage
  where singleton;
end;
$$;
revoke all on function class_schedule_reporting.sync() from public, anon, authenticated, service_role;

-- This RPC can see snapshot tables only. The API never falls back to operational rows.
create function public.read_class_schedule_report(
  first_day date, last_day date, monthly boolean,
  filter_shift text default null, filter_team text default null, filter_employee text default null
) returns jsonb
language sql stable security definer set search_path = '' as $$
  with state as (
    select last_synced_at, coverage_start from class_schedule_reporting.state where singleton
  ), available as (
    select t.* from class_schedule_reporting.totals t, state
    where t.day between greatest(first_day, state.coverage_start)
      and least(last_day, (state.last_synced_at at time zone 'Asia/Ho_Chi_Minh')::date)
      and state.coverage_start is not null
  ), filtered as (
    select case when monthly then date_trunc('month', day::timestamp)::date else day end as bucket,
           sum(requests)::integer as requests, sum(added)::integer as added, sum(cancelled)::integer as cancelled
    from available
    where (filter_shift is null or shift = filter_shift)
      and (filter_team is null or team = filter_team)
      and (filter_employee is null or employee = filter_employee)
    group by 1
  ), buckets as (
    select distinct case when monthly then date_trunc('month', d)::date else d::date end as day
    from state cross join lateral generate_series(
      greatest(first_day, coverage_start)::timestamp,
      least(last_day, (last_synced_at at time zone 'Asia/Ho_Chi_Minh')::date)::timestamp,
      interval '1 day'
    ) d
    where coverage_start is not null
  )
  select jsonb_build_object(
    'last_synced_at', state.last_synced_at,
    'coverage_start', state.coverage_start,
    'data', coalesce((select jsonb_agg(jsonb_build_object(
      'day', b.day, 'requests', coalesce(f.requests, 0), 'added', coalesce(f.added, 0),
      'cancelled', coalesce(f.cancelled, 0)) order by b.day)
      from buckets b left join filtered f on f.bucket = b.day), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(distinct team order by team) from available), '[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(distinct shift order by shift) from available), '[]'::jsonb),
    'employees', coalesce((select jsonb_agg(distinct employee order by employee) from available), '[]'::jsonb)
  ) from state;
$$;
revoke all on function public.read_class_schedule_report(date,date,boolean,text,text,text) from public, anon, authenticated;
grant execute on function public.read_class_schedule_report(date,date,boolean,text,text,text) to service_role;

create function public.read_class_schedule_dashboard(
  first_day date, last_day date, monthly boolean,
  filter_shift text, filter_team text, filter_employee text,
  month_first date, month_last date
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select public.read_class_schedule_report(first_day, last_day, monthly, filter_shift, filter_team, filter_employee)
    || case when month_first is null then '{}'::jsonb else jsonb_build_object(
      'monthly', public.read_class_schedule_report(month_first, month_last, true, filter_shift, filter_team, filter_employee)
    ) end;
$$;
revoke all on function public.read_class_schedule_dashboard(date,date,boolean,text,text,text,date,date) from public, anon, authenticated;
grant execute on function public.read_class_schedule_dashboard(date,date,boolean,text,text,text,date,date) to service_role;

-- Supabase pg_cron runs in UTC. The worker independently enforces Vietnamese slots.
select cron.schedule('class-report-0830', '30 1 * * *', 'select class_schedule_reporting.sync()');
select cron.schedule('class-report-hours', '0 3,5,7,10,15 * * *', 'select class_schedule_reporting.sync()');
select cron.schedule('class-report-close', '10 17 * * *', 'select class_schedule_reporting.sync()');
