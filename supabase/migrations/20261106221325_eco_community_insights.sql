alter table public.eco_profiles add column if not exists leaderboard_opt_in boolean not null default false;
alter table public.eco_profiles add column if not exists country_code text not null default 'TR' check (country_code ~ '^[A-Z]{2}$');

create index if not exists eco_community_earned_idx on public.eco_ledger (created_at,user_id) where event_type in ('cleanup','review') and halfpoints>0;
create index if not exists eco_community_report_idx on public.eco_reports (user_id,decided_at) where status='approved';

create table if not exists public.eco_ai_daily_usage (
  day date not null,
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  uses integer not null default 0 check (uses between 0 and 10),
  primary key(day,user_id)
);
alter table public.eco_ai_daily_usage enable row level security;
revoke all on public.eco_ai_daily_usage from public,anon,authenticated;
grant all on public.eco_ai_daily_usage to service_role;

create or replace function public.eco_community_insights(p_actor uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result jsonb; today date := (now() at time zone 'Europe/Istanbul')::date; start_week date := date_trunc('week', now() at time zone 'Europe/Istanbul')::date; start_month date := date_trunc('month', now() at time zone 'Europe/Istanbul')::date; last_active date; streak_count integer := 0;
begin
 if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
 with days as (select distinct (event_time at time zone 'Europe/Istanbul')::date as d from (select created_at event_time from public.eco_ledger where user_id=p_actor and event_type in ('cleanup','review') and halfpoints>0 union all select decided_at event_time from public.eco_reports where user_id=p_actor and status='approved') events where event_time<=now()) select max(d) into last_active from days;
 if last_active >= today-1 then
  with days as (select distinct (event_time at time zone 'Europe/Istanbul')::date as d from (select created_at event_time from public.eco_ledger where user_id=p_actor and event_type in ('cleanup','review') and halfpoints>0 union all select decided_at event_time from public.eco_reports where user_id=p_actor and status='approved') events where event_time<=now()), ranked as (select d,row_number() over(order by d desc) as rn from days where d<=last_active)
  select count(*)::integer into streak_count from ranked where d=last_active-(rn-1)::integer;
 end if;
 select jsonb_build_object(
  'opted_in',p.leaderboard_opt_in,
  'country',p.country_code,
  'streak_days',streak_count,
  'last_active',last_active,
  'approved_reports',(select count(*) from public.eco_reports r where r.user_id=p_actor and r.status='approved'),
  'approved_items',(select coalesce(sum(r.approved_count),0) from public.eco_reports r where r.user_id=p_actor and r.status='approved'),
  'review_count',(select count(*) from public.eco_ledger l where l.user_id=p_actor and l.event_type='review' and l.halfpoints>0),
  'periods', (select jsonb_object_agg(x.label, jsonb_build_object('items',x.items,'reports',x.reports,'earned_halfpoints',x.points,'reviews',x.reviews)) from (
    select d.label,
      (select coalesce(sum(r.approved_count),0) from public.eco_reports r where r.user_id=p_actor and r.status='approved' and r.decided_at >= (d.start_date::timestamp at time zone 'Europe/Istanbul') and r.decided_at<=now()) items,
      (select count(*) from public.eco_reports r where r.user_id=p_actor and r.status='approved' and r.decided_at >= (d.start_date::timestamp at time zone 'Europe/Istanbul') and r.decided_at<=now()) reports,
      (select coalesce(sum(l.halfpoints),0) from public.eco_ledger l where l.user_id=p_actor and l.event_type in ('cleanup','review') and l.halfpoints>0 and l.created_at >= (d.start_date::timestamp at time zone 'Europe/Istanbul') and l.created_at<=now()) points,
      (select count(*) from public.eco_ledger l where l.user_id=p_actor and l.event_type='review' and l.halfpoints>0 and l.created_at >= (d.start_date::timestamp at time zone 'Europe/Istanbul') and l.created_at<=now()) reviews
    from (values ('day',today),('week',start_week),('month',start_month)) as d(label,start_date)
  ) x)
 ) into result from public.eco_profiles p where p.user_id=p_actor;
 return result;
end $$;

create or replace function public.eco_community_leaderboard(p_actor uuid,p_period text,p_scope text)
returns table(place bigint,display_name text,city text,score_halfpoints bigint,is_me boolean)
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare start_date date;
begin
 if not exists(select 1 from public.eco_profiles p where p.user_id=p_actor and not p.is_blocked) then raise exception 'forbidden'; end if;
 if p_period not in ('week','month') or p_scope not in ('world','tr') then raise exception 'invalid_input'; end if;
 start_date:=date_trunc(case when p_period='week' then 'week' else 'month' end,now() at time zone 'Europe/Istanbul')::date;
 return query with scores as (
  select p.user_id,p.display_name,p.city,sum(l.halfpoints)::bigint as score from public.eco_profiles p join public.eco_ledger l on l.user_id=p.user_id
  where p.leaderboard_opt_in and not p.is_blocked and (p_scope='world' or p.country_code='TR') and l.event_type in ('cleanup','review') and l.halfpoints>0 and l.created_at >= (start_date::timestamp at time zone 'Europe/Istanbul') and l.created_at<=now()
  group by p.user_id,p.display_name,p.city
 ), ranked as (select dense_rank() over(order by score desc) as place,scores.* from scores)
 select ranked.place,ranked.display_name,ranked.city,ranked.score,ranked.user_id=p_actor from ranked order by ranked.place,ranked.display_name,ranked.user_id limit 100;
end $$;

create or replace function public.eco_community_visibility(p_actor uuid,p_visible boolean)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 update public.eco_profiles set leaderboard_opt_in=p_visible where user_id=p_actor and not is_blocked;
 if not found then raise exception 'forbidden'; end if;
 return p_visible;
end $$;

create or replace function public.eco_ai_claim(p_actor uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
declare current_day date := (now() at time zone 'Europe/Istanbul')::date; user_uses int; all_uses bigint;
begin
 if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
 perform pg_advisory_xact_lock(329152614);
 select coalesce(sum(uses),0),coalesce(sum(uses) filter(where user_id=p_actor),0) into all_uses,user_uses from public.eco_ai_daily_usage where day=current_day;
 if user_uses>=10 or all_uses>=100 then return false; end if;
 insert into public.eco_ai_daily_usage(day,user_id,uses) values(current_day,p_actor,1) on conflict(day,user_id) do update set uses=public.eco_ai_daily_usage.uses+1;
 return true;
end $$;

revoke all on function public.eco_community_insights(uuid),public.eco_community_leaderboard(uuid,text,text),public.eco_community_visibility(uuid,boolean),public.eco_ai_claim(uuid) from public,anon,authenticated;
grant execute on function public.eco_community_insights(uuid),public.eco_community_leaderboard(uuid,text,text),public.eco_community_visibility(uuid,boolean),public.eco_ai_claim(uuid) to service_role;
