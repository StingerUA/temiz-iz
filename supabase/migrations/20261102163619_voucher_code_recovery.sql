-- Private, versioned server-only signing keys allow a user's voucher code to
-- be recovered after a lost response without storing the code itself.
create schema if not exists eco_private;
revoke all on schema eco_private from public,anon,authenticated;
grant usage on schema eco_private to service_role;
create table eco_private.voucher_signing_keys (
  version integer primary key check(version > 0),
  secret bytea not null check(octet_length(secret) = 32),
  active boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index eco_voucher_one_active_key on eco_private.voucher_signing_keys(active) where active;
alter table eco_private.voucher_signing_keys enable row level security;
revoke all on eco_private.voucher_signing_keys from public,anon,authenticated;
grant select on eco_private.voucher_signing_keys to service_role;
insert into eco_private.voucher_signing_keys(version,secret,active) values(1,extensions.gen_random_bytes(32),true);
alter table public.eco_vouchers add column signing_key_version integer not null default 1 references eco_private.voucher_signing_keys(version);

create function public.eco_issue_voucher_managed(p_actor uuid,p_offer uuid,p_request uuid)
returns table(voucher_id uuid, code text)
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare previous public.eco_vouchers%rowtype; key_version integer; signing_key bytea; raw_code text; digest text; issued uuid;
begin
  if p_offer is null or p_request is null then raise exception 'invalid_request'; end if;
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  select * into previous from public.eco_vouchers where user_id=p_actor and request_id=p_request;
  if found then
    if previous.offer_id<>p_offer then raise exception 'idempotency_conflict'; end if;
    key_version:=previous.signing_key_version;
  else
    select k.version into key_version from eco_private.voucher_signing_keys k where k.active;
  end if;
  select k.secret into signing_key from eco_private.voucher_signing_keys k where k.version=key_version;
  if signing_key is null then raise exception 'signing_key_unavailable'; end if;
  raw_code:=substr(encode(extensions.hmac(convert_to('temiz-voucher-v1:'||p_actor::text||':'||p_offer::text||':'||p_request::text,'utf8'),signing_key,'sha256'),'hex'),1,32);
  digest:=encode(extensions.digest(raw_code,'sha256'),'hex');
  issued:=public.eco_issue_voucher(p_actor,p_offer,p_request,digest);
  update public.eco_vouchers set signing_key_version=key_version where id=issued and user_id=p_actor;
  return query select issued,raw_code;
end $$;

create function public.eco_get_voucher_code(p_actor uuid,p_voucher uuid)
returns text language plpgsql security invoker set search_path=pg_catalog,public as $$
declare existing public.eco_vouchers%rowtype; signing_key bytea; raw_code text;
begin
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'forbidden'; end if;
  select * into existing from public.eco_vouchers where id=p_voucher and user_id=p_actor;
  if not found then raise exception 'voucher_unavailable'; end if;
  select k.secret into signing_key from eco_private.voucher_signing_keys k where k.version=existing.signing_key_version;
  if signing_key is null then raise exception 'signing_key_unavailable'; end if;
  raw_code:=substr(encode(extensions.hmac(convert_to('temiz-voucher-v1:'||p_actor::text||':'||existing.offer_id::text||':'||existing.request_id::text,'utf8'),signing_key,'sha256'),'hex'),1,32);
  if encode(extensions.digest(raw_code,'sha256'),'hex')<>existing.code_digest then raise exception 'voucher_code_mismatch'; end if;
  return raw_code;
end $$;

revoke all on function public.eco_issue_voucher_managed(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.eco_get_voucher_code(uuid,uuid) from public,anon,authenticated;
grant execute on function public.eco_issue_voucher_managed(uuid,uuid,uuid) to service_role;
grant execute on function public.eco_get_voucher_code(uuid,uuid) to service_role;
