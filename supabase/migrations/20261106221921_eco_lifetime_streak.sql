create or replace function public.eco_lifetime_streak(p_actor uuid)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare answer integer;
begin
 if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
 with days as (
  select distinct (event_time at time zone 'Europe/Istanbul')::date as d from (
   select created_at event_time from public.eco_ledger where user_id=p_actor and event_type in ('cleanup','review') and halfpoints>0
   union all select decided_at event_time from public.eco_reports where user_id=p_actor and status='approved'
  ) events where event_time<=now()
 ), numbered as (select d,d-(row_number() over(order by d))::integer as grp from days),
 lengths as (select count(*) as n from numbered group by grp)
 select coalesce(max(n),0)::integer into answer from lengths;
 return answer;
end $$;
revoke all on function public.eco_lifetime_streak(uuid) from public,anon,authenticated;
grant execute on function public.eco_lifetime_streak(uuid) to service_role;
