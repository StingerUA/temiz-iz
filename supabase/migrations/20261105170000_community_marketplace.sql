-- Community groups, referral rewards and product-style offers.
-- Apply after 20261105105533_geo_location.sql. API access remains service-role only.
alter table public.eco_offers
  add column description text not null default '' check(length(description)<=2000),
  add column image_url text check(image_url is null or (length(image_url)<=500 and image_url ~ '^https://[^[:space:]]+$')),
  add column product_type text not null default 'voucher' check(product_type in ('voucher','product'));
alter table public.eco_vouchers add column group_id uuid;
alter table public.eco_profiles add column referral_code text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,12);
alter table public.eco_ledger drop constraint eco_ledger_event_type_check;
alter table public.eco_ledger add constraint eco_ledger_event_type_check
  check(event_type in ('cleanup','review','voucher','adjustment','referral'));

create table public.eco_groups (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(name) between 3 and 100),
 city text not null check(city in ('Adana','Aydın','İzmir')),
 owner_id uuid not null references public.eco_profiles(user_id),
 join_code text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,20),
 created_at timestamptz not null default now()
);
alter table public.eco_vouchers add constraint eco_vouchers_group_id_fkey
 foreign key(group_id) references public.eco_groups(id);
create table public.eco_group_members (
 user_id uuid primary key references public.eco_profiles(user_id) on delete cascade,
 group_id uuid not null references public.eco_groups(id) on delete cascade,
 role text not null check(role in ('admin','member')),
 joined_at timestamptz not null default now()
);
create index eco_group_members_group_idx on public.eco_group_members(group_id);
create table public.eco_group_ledger (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.eco_groups(id) on delete cascade,
 event_type text not null check(event_type in ('cleanup','voucher')),
 source_id uuid not null,
 halfpoints bigint not null check(halfpoints<>0),
 created_at timestamptz not null default now(),
 unique(group_id,event_type,source_id)
);
create index eco_group_ledger_group_idx on public.eco_group_ledger(group_id);
create table public.eco_referrals (
 invited_user_id uuid primary key references public.eco_profiles(user_id) on delete cascade,
 referrer_user_id uuid not null references public.eco_profiles(user_id),
 created_at timestamptz not null default now(),
 rewarded_at timestamptz,
 check(invited_user_id<>referrer_user_id)
);
create index eco_referrals_referrer_idx on public.eco_referrals(referrer_user_id);
create table public.eco_award_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
 event_type text not null check(event_type in ('cleanup','review','referral')),
 source_id uuid not null,
 halfpoints bigint not null check(halfpoints>0),
 group_id uuid references public.eco_groups(id),
 created_at timestamptz not null default now(),
 unique(user_id,event_type,source_id)
);
create index eco_award_events_user_idx on public.eco_award_events(user_id,created_at desc);

alter table public.eco_groups enable row level security;
alter table public.eco_group_members enable row level security;
alter table public.eco_group_ledger enable row level security;
alter table public.eco_referrals enable row level security;
alter table public.eco_award_events enable row level security;
revoke all on public.eco_groups,public.eco_group_members,public.eco_group_ledger,public.eco_referrals,public.eco_award_events from public,anon,authenticated;
grant select,insert,update,delete on public.eco_groups,public.eco_group_members,public.eco_group_ledger,public.eco_referrals,public.eco_award_events to service_role;

-- A member's subsequent approved cleanup is allocated to the team, not
-- simultaneously spendable as individual points. Older personal points stay personal.
create function public.eco_record_community_award()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare target_group uuid; inviter uuid;
begin
 if new.event_type='cleanup' then
   select group_id into target_group from public.eco_group_members where user_id=new.user_id for share;
   if target_group is not null then
     perform 1 from public.eco_groups where id=target_group for update;
     insert into public.eco_group_ledger(group_id,event_type,source_id,halfpoints)
       values(target_group,'cleanup',new.source_id,new.halfpoints);
     insert into public.eco_ledger(user_id,event_type,source_id,halfpoints)
       values(new.user_id,'adjustment',new.id,-new.halfpoints);
   end if;
   select referrer_user_id into inviter from public.eco_referrals
     where invited_user_id=new.user_id and rewarded_at is null for update;
   if inviter is not null then
     -- 1 TEMIZ point is credited only after the invitee's first approved cleanup.
     insert into public.eco_ledger(user_id,event_type,source_id,halfpoints)
       values(inviter,'referral',new.source_id,2);
     update public.eco_referrals set rewarded_at=now()
       where invited_user_id=new.user_id and rewarded_at is null;
   end if;
 end if;
 if new.event_type in ('cleanup','review','referral') and new.halfpoints>0 then
   insert into public.eco_award_events(user_id,event_type,source_id,halfpoints,group_id)
     values(new.user_id,new.event_type,new.source_id,new.halfpoints,target_group)
     on conflict(user_id,event_type,source_id) do nothing;
 end if;
 return new;
end $$;
create trigger eco_ledger_community_awards after insert on public.eco_ledger
 for each row when (new.event_type in ('cleanup','review','referral'))
 execute function public.eco_record_community_award();

create function public.eco_group_snapshot(p_actor uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare membership public.eco_group_members%rowtype; group_row public.eco_groups%rowtype;
begin
 select * into membership from public.eco_group_members where user_id=p_actor;
 if not found then return null; end if;
 select * into group_row from public.eco_groups where id=membership.group_id;
 return jsonb_build_object('id',group_row.id,'name',group_row.name,'city',group_row.city,
  'role',membership.role,
  'join_code',case when membership.role='admin' then group_row.join_code else null end,
  'balance_halfpoints',(select coalesce(sum(halfpoints),0) from public.eco_group_ledger where group_id=group_row.id),
  'members',(select coalesce(jsonb_agg(jsonb_build_object(
     'user_id',p.user_id,'name',p.display_name,'role',m.role) order by m.joined_at),'[]'::jsonb)
     from public.eco_group_members m join public.eco_profiles p on p.user_id=m.user_id where m.group_id=group_row.id));
end $$;

create function public.eco_create_group(p_actor uuid,p_name text,p_city text)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare group_id uuid;
begin
 if p_name is null or length(trim(p_name)) not between 3 and 100
  or p_city is null or p_city not in ('Adana','Aydın','İzmir') then raise exception 'invalid_group'; end if;
 perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
 if not found then raise exception 'forbidden'; end if;
 if exists(select 1 from public.eco_group_members where user_id=p_actor) then raise exception 'already_in_group'; end if;
 insert into public.eco_groups(name,city,owner_id)
   values(trim(p_name),p_city,p_actor) returning id into group_id;
 insert into public.eco_group_members(user_id,group_id,role) values(p_actor,group_id,'admin');
 return group_id;
end $$;

create function public.eco_join_group(p_actor uuid,p_code text)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare group_id uuid;
begin
 if p_code is null or p_code !~ '^[0-9a-fA-F]{20}$' then raise exception 'invalid_group_code'; end if;
 perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
 if not found then raise exception 'forbidden'; end if;
 if exists(select 1 from public.eco_group_members where user_id=p_actor) then raise exception 'already_in_group'; end if;
 select id into group_id from public.eco_groups where join_code=lower(p_code);
 if not found then raise exception 'invalid_group_code'; end if;
 insert into public.eco_group_members(user_id,group_id,role) values(p_actor,group_id,'member');
 return group_id;
end $$;

create function public.eco_leave_group(p_actor uuid)
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
declare membership public.eco_group_members%rowtype;
begin
 select * into membership from public.eco_group_members where user_id=p_actor for update;
 if not found then raise exception 'not_in_group'; end if;
 if membership.role='admin' then raise exception 'group_admin_cannot_leave'; end if;
 delete from public.eco_group_members where user_id=p_actor;
end $$;

create function public.eco_apply_referral(p_actor uuid,p_code text)
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
declare inviter uuid;
begin
 if p_code is null or p_code !~ '^[0-9a-fA-F]{12}$' then raise exception 'invalid_referral_code'; end if;
 perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
 if not found then raise exception 'forbidden'; end if;
 if exists(select 1 from public.eco_referrals where invited_user_id=p_actor)
  or exists(select 1 from public.eco_reports where user_id=p_actor and status='approved')
 then raise exception 'referral_unavailable'; end if;
 select user_id into inviter from public.eco_profiles
  where referral_code=lower(p_code) and user_id<>p_actor and not is_blocked;
 if not found then raise exception 'invalid_referral_code'; end if;
 insert into public.eco_referrals(invited_user_id,referrer_user_id) values(p_actor,inviter);
end $$;

-- Group purchases produce the existing recoverable partner voucher, owned by
-- the group's administrator. Inventory and group balance are locked atomically.
create function public.eco_issue_group_voucher(p_actor uuid,p_group uuid,p_offer uuid,p_request uuid)
returns table(voucher_id uuid,code text)
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare existing public.eco_vouchers%rowtype; selected_offer public.eco_offers%rowtype;
 group_balance bigint; key_version integer; signing_key bytea; raw_code text; digest text; issued uuid;
begin
 if p_group is null or p_offer is null or p_request is null then raise exception 'invalid_request'; end if;
 if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
 perform 1 from public.eco_groups where id=p_group for update;
 if not found or not exists(select 1 from public.eco_group_members where user_id=p_actor and group_id=p_group and role='admin')
 then raise exception 'forbidden'; end if;
 select * into existing from public.eco_vouchers where user_id=p_actor and request_id=p_request;
 if found then
   if existing.group_id is distinct from p_group or existing.offer_id is distinct from p_offer then raise exception 'idempotency_conflict'; end if;
   return query select existing.id,public.eco_get_voucher_code(p_actor,existing.id);return;
 end if;
 select * into selected_offer from public.eco_offers where id=p_offer for update;
 if not found or not selected_offer.active or selected_offer.available<1 or
   not exists(select 1 from public.eco_partners where id=selected_offer.partner_id and status='approved')
 then raise exception 'offer_unavailable'; end if;
 select coalesce(sum(halfpoints),0) into group_balance from public.eco_group_ledger where group_id=p_group;
 if group_balance<selected_offer.price_halfpoints then raise exception 'insufficient_points'; end if;
 select k.version,k.secret into key_version,signing_key from eco_private.voucher_signing_keys k where k.active;
 if signing_key is null then raise exception 'signing_key_unavailable'; end if;
 raw_code:=substr(encode(extensions.hmac(convert_to('temiz-voucher-v1:'||p_actor::text||':'||p_offer::text||':'||p_request::text,'utf8'),signing_key,'sha256'),'hex'),1,32);
 digest:=encode(extensions.digest(raw_code,'sha256'),'hex');
 insert into public.eco_vouchers(user_id,offer_id,request_id,code_digest,signing_key_version,group_id)
   values(p_actor,p_offer,p_request,digest,key_version,p_group) returning id into issued;
 insert into public.eco_group_ledger(group_id,event_type,source_id,halfpoints)
   values(p_group,'voucher',issued,-selected_offer.price_halfpoints);
 update public.eco_offers set available=available-1 where id=p_offer;
 return query select issued,raw_code;
end $$;

revoke all on function public.eco_group_snapshot(uuid) from public,anon,authenticated;
revoke all on function public.eco_create_group(uuid,text,text) from public,anon,authenticated;
revoke all on function public.eco_join_group(uuid,text) from public,anon,authenticated;
revoke all on function public.eco_leave_group(uuid) from public,anon,authenticated;
revoke all on function public.eco_apply_referral(uuid,text) from public,anon,authenticated;
revoke all on function public.eco_issue_group_voucher(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.eco_group_snapshot(uuid) to service_role;
grant execute on function public.eco_create_group(uuid,text,text) to service_role;
grant execute on function public.eco_join_group(uuid,text) to service_role;
grant execute on function public.eco_leave_group(uuid) to service_role;
grant execute on function public.eco_apply_referral(uuid,text) to service_role;
grant execute on function public.eco_issue_group_voucher(uuid,uuid,uuid,uuid) to service_role;
