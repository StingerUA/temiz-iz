-- Product details, earned-point notifications and a single-use referral reward.
-- Private tables remain accessible only to the verified application server.
alter table public.eco_offers
  add column description text not null default '' check (length(description) <= 4000),
  add column image_drive_file_id text,
  add column image_media_type text check (image_media_type in ('image/jpeg','image/png','image/webp')),
  add constraint eco_offer_image_pair check ((image_drive_file_id is null) = (image_media_type is null));

alter table public.eco_ledger drop constraint eco_ledger_event_type_check;
alter table public.eco_ledger add constraint eco_ledger_event_type_check
  check (event_type in ('cleanup','review','voucher','adjustment','referral'));

create table public.eco_invite_codes (
  user_id uuid primary key references public.eco_profiles(user_id) on delete cascade,
  code uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table public.eco_referrals (
  invited_user_id uuid primary key references public.eco_profiles(user_id) on delete cascade,
  inviter_user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  check (invited_user_id <> inviter_user_id)
);
create index eco_referrals_inviter_idx on public.eco_referrals(inviter_user_id);
create table public.eco_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  ledger_id uuid not null unique references public.eco_ledger(id) on delete cascade,
  kind text not null check (kind in ('cleanup','referral','group_cleanup','group_referral')),
  halfpoints bigint not null check (halfpoints > 0),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index eco_notifications_unseen_idx on public.eco_notifications(user_id,created_at) where seen_at is null;
alter table public.eco_invite_codes enable row level security;
alter table public.eco_referrals enable row level security;
alter table public.eco_notifications enable row level security;
revoke all on public.eco_invite_codes, public.eco_referrals, public.eco_notifications from public,anon,authenticated;
grant all on public.eco_invite_codes, public.eco_referrals, public.eco_notifications to service_role;

create function public.eco_invite_code(p_actor uuid)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result uuid;
begin
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
  insert into public.eco_invite_codes(user_id) values(p_actor)
    on conflict(user_id) do update set user_id=excluded.user_id returning code into result;
  return result;
end $$;

-- p_admin and p_invite are passed only by the service, after verifying identity
-- and checking that the Auth account is recent. An existing profile cannot be referred.
create function public.eco_register_invited_profile(p_actor uuid,p_name text,p_city text,p_admin boolean,p_invite uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
declare inserted uuid; inviter uuid;
begin
  insert into public.eco_profiles(user_id,display_name,city,is_admin)
    values(p_actor,p_name,p_city,p_admin) on conflict(user_id) do nothing returning user_id into inserted;
  if inserted is null then return false; end if;
  select c.user_id into inviter from public.eco_invite_codes c
    join public.eco_profiles p on p.user_id=c.user_id and not p.is_blocked
    where c.code=p_invite and c.user_id<>p_actor;
  if inviter is not null then
    insert into public.eco_referrals(invited_user_id,inviter_user_id) values(p_actor,inviter)
      on conflict(invited_user_id) do nothing;
  end if;
  return true;
end $$;
revoke all on function public.eco_invite_code(uuid) from public,anon,authenticated;
revoke all on function public.eco_register_invited_profile(uuid,text,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.eco_invite_code(uuid) to service_role;
grant execute on function public.eco_register_invited_profile(uuid,text,text,boolean,uuid) to service_role;

create table public.eco_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100),
  owner_id uuid not null references public.eco_profiles(user_id),
  invite_code uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table public.eco_group_members (
  user_id uuid primary key references public.eco_profiles(user_id) on delete cascade,
  group_id uuid not null references public.eco_groups(id) on delete cascade,
  joined_at timestamptz not null default now()
);
create index eco_group_members_group_idx on public.eco_group_members(group_id);
create table public.eco_group_ledger (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.eco_groups(id),
  user_id uuid not null references public.eco_profiles(user_id),
  event_type text not null check(event_type in ('cleanup','review','referral','voucher')),
  source_id uuid not null,
  halfpoints bigint not null check(halfpoints <> 0),
  created_at timestamptz not null default now(),
  unique(group_id,event_type,source_id)
);
create index eco_group_ledger_group_idx on public.eco_group_ledger(group_id,created_at);
alter table public.eco_vouchers add column funding_group_id uuid references public.eco_groups(id);
alter table public.eco_groups enable row level security;
alter table public.eco_group_members enable row level security;
alter table public.eco_group_ledger enable row level security;
revoke all on public.eco_groups,public.eco_group_members,public.eco_group_ledger from public,anon,authenticated;
grant all on public.eco_groups,public.eco_group_members,public.eco_group_ledger to service_role;

create function public.eco_create_group(p_actor uuid,p_name text)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare created uuid;
begin
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  if exists(select 1 from public.eco_group_members where user_id=p_actor) then raise exception 'already_in_group'; end if;
  insert into public.eco_groups(name,owner_id) values(p_name,p_actor) returning id into created;
  insert into public.eco_group_members(user_id,group_id) values(p_actor,created);
  return created;
end $$;
create function public.eco_join_group(p_actor uuid,p_code uuid)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare target uuid;
begin
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  if exists(select 1 from public.eco_group_members where user_id=p_actor) then raise exception 'already_in_group'; end if;
  select id into target from public.eco_groups where invite_code=p_code;
  if target is null then raise exception 'group_not_found'; end if;
  insert into public.eco_group_members(user_id,group_id) values(p_actor,target);
  return target;
end $$;
create function public.eco_leave_group(p_actor uuid)
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  if exists(select 1 from public.eco_groups where owner_id=p_actor and id=(select group_id from public.eco_group_members where user_id=p_actor)) then raise exception 'owner_cannot_leave'; end if;
  delete from public.eco_group_members where user_id=p_actor;
end $$;
create function public.eco_group_balance(p_actor uuid,p_group uuid)
returns bigint language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from public.eco_group_members m join public.eco_profiles p on p.user_id=m.user_id and not p.is_blocked where m.user_id=p_actor and m.group_id=p_group) then raise exception 'forbidden'; end if;
  return (select coalesce(sum(halfpoints),0)::bigint from public.eco_group_ledger where group_id=p_group);
end $$;
revoke all on function public.eco_create_group(uuid,text),public.eco_join_group(uuid,uuid),public.eco_leave_group(uuid),public.eco_group_balance(uuid,uuid) from public,anon,authenticated;
grant execute on function public.eco_create_group(uuid,text),public.eco_join_group(uuid,uuid),public.eco_leave_group(uuid),public.eco_group_balance(uuid,uuid) to service_role;

-- A referral earns 0.5 point once, after the invited user's first cleanup that
-- actually receives points. The ledger unique key makes the reward idempotent.
create function public.eco_after_points_insert()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare inviter uuid; team uuid; notification_kind text;
begin
  if new.halfpoints <= 0 then return new; end if;
  if new.event_type in ('cleanup','review','referral') then
    -- Serialize membership changes against the allocation of an earned credit.
    perform 1 from public.eco_profiles where user_id=new.user_id for update;
    select group_id into team from public.eco_group_members where user_id=new.user_id;
    if team is not null then
      insert into public.eco_group_ledger(group_id,user_id,event_type,source_id,halfpoints)
        values(team,new.user_id,new.event_type,new.source_id,new.halfpoints);
      -- The two personal ledger entries commit together, so no points can be spent twice.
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
revoke all on function public.eco_after_points_insert() from public,anon,authenticated;
grant execute on function public.eco_after_points_insert() to service_role;
create trigger eco_ledger_points_notification after insert on public.eco_ledger
  for each row execute function public.eco_after_points_insert();

-- The group owner spends only the group balance. The request id and voucher
-- code remain recoverable after a lost response, just like personal vouchers.
create function public.eco_issue_group_voucher(p_actor uuid,p_group uuid,p_offer uuid,p_request uuid)
returns table(voucher_id uuid,code text) language plpgsql security invoker set search_path=pg_catalog,public as $$
declare previous public.eco_vouchers%rowtype; offer public.eco_offers%rowtype; key_version integer; signing_key bytea; raw_code text; digest text; issued uuid; balance bigint;
begin
  if p_offer is null or p_request is null then raise exception 'invalid_request'; end if;
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  perform 1 from public.eco_groups g join public.eco_group_members m on m.group_id=g.id and m.user_id=p_actor
    where g.id=p_group and g.owner_id=p_actor for update of g;
  if not found then raise exception 'forbidden'; end if;
  select * into previous from public.eco_vouchers where user_id=p_actor and request_id=p_request;
  if found then
    if previous.offer_id<>p_offer or previous.funding_group_id is distinct from p_group then raise exception 'idempotency_conflict'; end if;
    key_version:=previous.signing_key_version; issued:=previous.id;
  else
    select k.version into key_version from eco_private.voucher_signing_keys k where k.active;
  end if;
  select k.secret into signing_key from eco_private.voucher_signing_keys k where k.version=key_version;
  if signing_key is null then raise exception 'signing_key_unavailable'; end if;
  raw_code:=substr(encode(extensions.hmac(convert_to('temiz-voucher-v1:'||p_actor::text||':'||p_offer::text||':'||p_request::text,'utf8'),signing_key,'sha256'),'hex'),1,32);
  digest:=encode(extensions.digest(raw_code,'sha256'),'hex');
  if issued is null then
    select * into offer from public.eco_offers where id=p_offer for update;
    if not found or not offer.active or offer.available<1 or not exists(select 1 from public.eco_partners where id=offer.partner_id and status='approved') then raise exception 'offer_unavailable'; end if;
    select coalesce(sum(halfpoints),0) into balance from public.eco_group_ledger where group_id=p_group;
    if balance<offer.price_halfpoints then raise exception 'insufficient_points'; end if;
    insert into public.eco_vouchers(user_id,offer_id,request_id,code_digest,signing_key_version,funding_group_id)
      values(p_actor,p_offer,p_request,digest,key_version,p_group) returning id into issued;
    insert into public.eco_group_ledger(group_id,user_id,event_type,source_id,halfpoints)
      values(p_group,p_actor,'voucher',issued,-offer.price_halfpoints);
    update public.eco_offers set available=available-1 where id=p_offer;
  end if;
  return query select issued,raw_code;
end $$;
revoke all on function public.eco_issue_group_voucher(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.eco_issue_group_voucher(uuid,uuid,uuid,uuid) to service_role;
