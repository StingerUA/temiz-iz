-- SHA-256 fingerprints are computed by the server from the original bytes.
-- The registry is never exposed to browser roles; it is shared by all reports.
create table public.eco_photo_fingerprints (
  sha256 text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.eco_photo_fingerprints enable row level security;
revoke all on table public.eco_photo_fingerprints from public, anon, authenticated;
grant select, insert on table public.eco_photo_fingerprints to service_role;

alter table public.eco_report_photos add column sha256 text
  check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
create index eco_report_photos_unindexed_idx on public.eco_report_photos(id) where sha256 is null;

-- Existing records are indexed lazily by the trusted API from private Drive
-- bytes. Two older records may legitimately already contain the same file.
create function public.eco_backfill_photo_fingerprint(p_photo uuid, p_hash text)
returns void language plpgsql security invoker set search_path = pg_catalog, public as $$
declare previous_hash text;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_photos'; end if;
  select sha256 into previous_hash from public.eco_report_photos where id=p_photo for update;
  if not found then raise exception 'invalid_photos'; end if;
  if previous_hash is not null and previous_hash <> p_hash then raise exception 'invalid_photos'; end if;
  insert into public.eco_photo_fingerprints(sha256) values(p_hash) on conflict do nothing;
  update public.eco_report_photos set sha256=p_hash where id=p_photo and sha256 is null;
end $$;
revoke all on function public.eco_backfill_photo_fingerprint(uuid,text) from public,anon,authenticated;
grant execute on function public.eco_backfill_photo_fingerprint(uuid,text) to service_role;

-- Preserve the original idempotency and report transaction, then register all
-- three hashes in that same transaction. A concurrent repeat rolls back fully.
create function public.eco_create_report_with_hashes(
  p_actor uuid, p_nonce uuid, p_city text, p_count integer,
  p_file_ids text[], p_media_types text[], p_hashes text[]
) returns table(report_id uuid, created boolean)
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare result record; kinds text[] := array['before','after','disposal']; i integer;
begin
  if coalesce(array_length(p_hashes,1),0) <> 3 then raise exception 'invalid_photos'; end if;
  for i in 1..3 loop
    if p_hashes[i] is null or p_hashes[i] !~ '^[0-9a-f]{64}$' then raise exception 'invalid_photos'; end if;
  end loop;
  select * into result from public.eco_create_report(p_actor,p_nonce,p_city,p_count,p_file_ids,p_media_types);
  if result.created then
    for i in 1..3 loop
      begin
        insert into public.eco_photo_fingerprints(sha256) values(p_hashes[i]);
      exception when unique_violation then
        raise exception 'duplicate_photo';
      end;
      update public.eco_report_photos set sha256=p_hashes[i]
        where eco_report_photos.report_id=result.report_id and kind=kinds[i];
      if not found then raise exception 'invalid_photos'; end if;
    end loop;
  end if;
  return query select result.report_id, result.created;
end $$;
revoke all on function public.eco_create_report_with_hashes(uuid,uuid,text,integer,text[],text[],text[]) from public,anon,authenticated;
grant execute on function public.eco_create_report_with_hashes(uuid,uuid,text,integer,text[],text[],text[]) to service_role;
