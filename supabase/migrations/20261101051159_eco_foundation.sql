-- INITIAL DRAFT: apply only to a NEW dedicated Supabase project after review.
-- All writes go through a trusted server which validates the Supabase session.
-- No browser client may possess the secret/service-role key.

create table public.eco_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 100),
  city text not null check (city in ('Adana','Aydın','İzmir')),
  is_admin boolean not null default false,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.eco_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  client_nonce uuid not null,
  city text not null check (city in ('Adana','Aydın','İzmir')),
  claimed_count integer not null check (claimed_count between 1 and 100),
  approved_count integer check (approved_count between 0 and 100),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  ai_status text not null check (ai_status in ('complete','unavailable')),
  ai_suggestions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique(user_id,client_nonce)
);
create table public.eco_report_photos (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.eco_reports(id) on delete cascade,
  kind text not null check(kind in ('before','after','disposal')),
  drive_file_id text not null unique,
  media_type text not null check(media_type in ('image/jpeg','image/png','image/webp')),
  unique(report_id,kind)
);
create table public.eco_votes (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.eco_reports(id) on delete cascade,
  reviewer_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  choice text not null check(choice in ('yes','no','unsure')),
  created_at timestamptz not null default now(),
  unique(report_id,reviewer_id)
);
create table public.eco_partners (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.eco_profiles(user_id) on delete cascade,
  name text not null check(length(name) between 1 and 100),
  city text not null check(city in ('Adana','Aydın','İzmir')),
  status text not null default 'pending' check(status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now()
);
create table public.eco_offers (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.eco_partners(id) on delete cascade,
  title text not null check(length(title) between 1 and 150),
  value_kurus integer not null default 10000 check(value_kurus > 0),
  price_halfpoints bigint not null default 2000 check(price_halfpoints > 0),
  available integer not null check(available >= 0),
  terms text not null default '' check(length(terms) <= 4000),
  active boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.eco_vouchers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.eco_profiles(user_id),
  offer_id uuid not null references public.eco_offers(id),
  request_id uuid not null,
  code_digest text not null unique check(code_digest ~ '^[0-9a-f]{64}$'),
  status text not null default 'issued' check(status in ('issued','redeemed','cancelled')),
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  unique(user_id,request_id)
);
create table public.eco_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.eco_profiles(user_id),
  event_type text not null check(event_type in ('cleanup','review','voucher','adjustment')),
  source_id uuid not null,
  halfpoints bigint not null check(halfpoints <> 0),
  created_at timestamptz not null default now(),
  unique(user_id,event_type,source_id)
);
create index eco_reports_status_city_idx on public.eco_reports(status,city,created_at);
create index eco_ledger_user_idx on public.eco_ledger(user_id,created_at);
create index eco_votes_report_idx on public.eco_votes(report_id);

alter table public.eco_profiles enable row level security;
alter table public.eco_reports enable row level security;
alter table public.eco_report_photos enable row level security;
alter table public.eco_votes enable row level security;
alter table public.eco_partners enable row level security;
alter table public.eco_offers enable row level security;
alter table public.eco_vouchers enable row level security;
alter table public.eco_ledger enable row level security;
revoke all on public.eco_profiles,public.eco_reports,public.eco_report_photos,public.eco_votes,public.eco_partners,public.eco_offers,public.eco_vouchers,public.eco_ledger from public,anon,authenticated;
grant all on public.eco_profiles,public.eco_reports,public.eco_report_photos,public.eco_votes,public.eco_partners,public.eco_offers,public.eco_vouchers,public.eco_ledger to service_role;

-- Only the authenticated application server can invoke these functions.
-- p_actor is derived from a verified session by that server, never from request JSON.
create function public.eco_record_vote(p_actor uuid,p_report uuid,p_choice text)
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
declare r public.eco_reports%rowtype;
begin
  if p_choice not in ('yes','no','unsure') then raise exception 'invalid_vote'; end if;
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
  select * into r from public.eco_reports where id=p_report for update;
  if not found or r.status <> 'pending' or r.user_id=p_actor then raise exception 'vote_not_allowed'; end if;
  insert into public.eco_votes(report_id,reviewer_id,choice) values(p_report,p_actor,p_choice);
end $$;

create function public.eco_moderate_report(p_actor uuid,p_report uuid,p_verdict text,p_count integer)
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
declare r public.eco_reports%rowtype;
begin
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and is_admin and not is_blocked) then raise exception 'forbidden'; end if;
  if p_verdict not in ('approved','rejected') then raise exception 'invalid_verdict'; end if;
  select * into r from public.eco_reports where id=p_report for update;
  if not found or r.status <> 'pending' then raise exception 'already_decided'; end if;
  if p_count is null or p_count < 0 or p_count > r.claimed_count then raise exception 'invalid_count'; end if;
  if (select count(*) from public.eco_report_photos where report_id=p_report) <> 3 then raise exception 'incomplete_photos'; end if;
  if p_verdict='rejected' then p_count:=0; end if;
  update public.eco_reports set status=p_verdict,approved_count=p_count,decided_at=now() where id=p_report;
  if p_count>0 then
    insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values(r.user_id,'cleanup',r.id,p_count*5);
  end if;
  insert into public.eco_ledger(user_id,event_type,source_id,halfpoints)
  select v.reviewer_id,'review',v.id,2 from public.eco_votes v
  join public.eco_profiles p on p.user_id=v.reviewer_id and not p.is_blocked
  where v.report_id=p_report and ((v.choice='yes' and p_verdict='approved') or (v.choice='no' and p_verdict='rejected'));
end $$;

create function public.eco_issue_voucher(p_actor uuid,p_offer uuid,p_request uuid,p_code_digest text)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare o public.eco_offers%rowtype; existing public.eco_vouchers%rowtype; v_id uuid; balance bigint;
begin
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  select * into existing from public.eco_vouchers where user_id=p_actor and request_id=p_request;
  if found then
    if existing.offer_id is distinct from p_offer or existing.code_digest is distinct from p_code_digest then raise exception 'idempotency_conflict'; end if;
    return existing.id;
  end if;
  if p_code_digest is null or p_code_digest !~ '^[0-9a-f]{64}$' then raise exception 'invalid_code'; end if;
  select * into o from public.eco_offers where id=p_offer for update;
  if not found or not o.active or o.available<1 or not exists(select 1 from public.eco_partners where id=o.partner_id and status='approved') then raise exception 'offer_unavailable'; end if;
  select coalesce(sum(halfpoints),0) into balance from public.eco_ledger where user_id=p_actor;
  if balance<o.price_halfpoints then raise exception 'insufficient_points'; end if;
  insert into public.eco_vouchers(user_id,offer_id,request_id,code_digest) values(p_actor,p_offer,p_request,p_code_digest) returning id into v_id;
  insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values(p_actor,'voucher',v_id,-o.price_halfpoints);
  update public.eco_offers set available=available-1 where id=o.id;
  return v_id;
end $$;

create function public.eco_redeem_voucher(p_actor uuid,p_digest text)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v public.eco_vouchers%rowtype; partner_owner uuid;
begin
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
  select * into v from public.eco_vouchers where code_digest=p_digest for update;
  if not found or v.status<>'issued' then raise exception 'voucher_unavailable'; end if;
  select p.owner_id into partner_owner from public.eco_offers o join public.eco_partners p on p.id=o.partner_id where o.id=v.offer_id and p.status='approved';
  if partner_owner is null or partner_owner<>p_actor then raise exception 'forbidden'; end if;
  update public.eco_vouchers set status='redeemed',redeemed_at=now() where id=v.id;
  return v.id;
end $$;
revoke all on function public.eco_record_vote(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.eco_moderate_report(uuid,uuid,text,integer) from public,anon,authenticated;
revoke all on function public.eco_issue_voucher(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.eco_redeem_voucher(uuid,text) from public,anon,authenticated;
grant execute on function public.eco_record_vote(uuid,uuid,text) to service_role;
grant execute on function public.eco_moderate_report(uuid,uuid,text,integer) to service_role;
grant execute on function public.eco_issue_voucher(uuid,uuid,uuid,text) to service_role;
grant execute on function public.eco_redeem_voucher(uuid,text) to service_role;
