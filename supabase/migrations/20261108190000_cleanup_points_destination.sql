-- Explicit destination for cleanup points. Null is reserved for legacy reports.
alter table public.eco_reports
  add column points_destination text check (points_destination is null or points_destination in ('personal','group')),
  add column points_group_id uuid references public.eco_groups(id),
  add constraint eco_reports_points_destination_pair check (
    (points_destination='group' and points_group_id is not null)
    or (points_destination in ('personal') and points_group_id is null)
    or (points_destination is null and points_group_id is null)
  );

create function public.eco_create_report_geo_v2(
  p_actor uuid,p_nonce uuid,p_city text,p_count integer,p_file_ids text[],p_media_types text[],p_hashes text[],
  p_type text,p_lat numeric,p_lng numeric,p_geo jsonb,p_points_destination text,p_group_id uuid
) returns table(report_id uuid,created boolean)
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result record; previous public.eco_reports%rowtype;
begin
  if p_points_destination is null or p_points_destination not in ('personal','group') then raise exception 'invalid_report'; end if;
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  if p_points_destination='personal' and p_group_id is not null then raise exception 'invalid_report'; end if;
  if p_points_destination='group' then
    if p_group_id is null or not exists(
      select 1 from public.eco_group_members where user_id=p_actor and group_id=p_group_id
    ) then raise exception 'forbidden'; end if;
  end if;
  select * into result from public.eco_create_report_geo(
    p_actor,p_nonce,p_city,p_count,p_file_ids,p_media_types,p_hashes,p_type,p_lat,p_lng,p_geo
  );
  if result.created then
    update public.eco_reports set points_destination=p_points_destination,points_group_id=p_group_id
      where id=result.report_id and user_id=p_actor;
  else
    select * into previous from public.eco_reports where id=result.report_id;
    if previous.points_destination is not null and (previous.points_destination is distinct from p_points_destination
       or previous.points_group_id is distinct from p_group_id) then
      raise exception 'idempotency_conflict';
    end if;
  end if;
  return query select result.report_id,result.created;
end $$;
revoke all on function public.eco_create_report_geo_v2(uuid,uuid,text,integer,text[],text[],text[],text,numeric,numeric,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.eco_create_report_geo_v2(uuid,uuid,text,integer,text[],text[],text[],text,numeric,numeric,jsonb,text,uuid) to service_role;

-- Cleanup credits follow the destination explicitly selected at submission.
-- Legacy reports (null destination), reviews and referral credits retain their
-- original membership-based allocation behavior.
create or replace function public.eco_after_points_insert()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare inviter uuid; team uuid; notification_kind text; destination text;
begin
  if new.halfpoints <= 0 then return new; end if;
  if new.event_type in ('cleanup','review','referral') then
    perform 1 from public.eco_profiles where user_id=new.user_id for update;
    if new.event_type='cleanup' then
      select points_destination,points_group_id into destination,team
        from public.eco_reports where id=new.source_id;
      if destination is null then
        select group_id into team from public.eco_group_members where user_id=new.user_id;
      elsif destination='personal' then
        team:=null;
      end if;
    else
      select group_id into team from public.eco_group_members where user_id=new.user_id;
    end if;
    if team is not null then
      insert into public.eco_group_ledger(group_id,user_id,event_type,source_id,halfpoints)
        values(team,new.user_id,new.event_type,new.source_id,new.halfpoints);
      insert into public.eco_ledger(user_id,event_type,source_id,halfpoints)
        values(new.user_id,'adjustment',new.id,-new.halfpoints);
    end if;
  end if;
  if new.event_type in ('cleanup','referral') then
    notification_kind:=case when team is null then new.event_type else 'group_'||new.event_type end;
    insert into public.eco_notifications(user_id,ledger_id,kind,halfpoints)
      values(new.user_id,new.id,notification_kind,new.halfpoints) on conflict(ledger_id) do nothing;
  end if;
  if new.event_type = 'cleanup' then
    update public.eco_referrals r set rewarded_at=now()
      from public.eco_profiles p
      where r.invited_user_id=new.user_id and r.rewarded_at is null
        and p.user_id=r.inviter_user_id and not p.is_blocked
      returning r.inviter_user_id into inviter;
    if inviter is not null then
      insert into public.eco_ledger(user_id,event_type,source_id,halfpoints)
        values(inviter,'referral',new.user_id,1) on conflict(user_id,event_type,source_id) do nothing;
    end if;
  end if;
  return new;
end $$;
