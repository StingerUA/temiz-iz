-- Litter observations are not cleanup claims and do not create points.
-- Photos and precise coordinates remain private until human moderation.
create table public.eco_litter_spots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  client_nonce uuid not null,
  city text not null check (city in ('Adana', 'Aydın', 'İzmir')),
  latitude numeric(9,6) not null check (latitude between -90 and 90),
  longitude numeric(9,6) not null check (longitude between -180 and 180),
  waste_type text not null check (waste_type in ('plastic','glass','metal','paper','mixed','other')),
  approx_count integer not null check (approx_count between 1 and 10000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  drive_file_id text not null check (drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  media_type text not null check (media_type in ('image/jpeg','image/png','image/webp')),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique(user_id,client_nonce)
);
create index eco_litter_spots_status_city_created_idx on public.eco_litter_spots(status,city,created_at desc);
alter table public.eco_litter_spots enable row level security;
revoke all on table public.eco_litter_spots from public,anon,authenticated;
grant select,insert,update on table public.eco_litter_spots to service_role;

create function public.eco_create_litter_spot(
 p_actor uuid,p_nonce uuid,p_city text,p_lat numeric,p_lng numeric,p_waste_type text,
 p_count integer,p_file_id text,p_media_type text,p_hash text
) returns table(spot_id uuid,created boolean)
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare prior public.eco_litter_spots%rowtype; new_id uuid;
begin
 if p_actor is null or p_nonce is null or p_city is null or p_city not in ('Adana','Aydın','İzmir') or p_lat is null or p_lng is null
  or p_lat not between -90 and 90 or p_lng not between -180 and 180
  or p_waste_type is null or p_waste_type not in ('plastic','glass','metal','paper','mixed','other')
  or p_count is null or p_count not between 1 and 10000 or p_file_id is null or p_file_id !~ '^[A-Za-z0-9_-]{10,200}$'
  or p_media_type is null or p_media_type not in ('image/jpeg','image/png','image/webp') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
 then raise exception 'invalid_spot'; end if;
 perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
 if not found then raise exception 'forbidden'; end if;
 select * into prior from public.eco_litter_spots where user_id=p_actor and client_nonce=p_nonce;
 if found then
   if prior.city<>p_city or prior.latitude<>round(p_lat,6) or prior.longitude<>round(p_lng,6)
      or prior.waste_type<>p_waste_type or prior.approx_count<>p_count or prior.sha256<>p_hash
   then raise exception 'idempotency_conflict'; end if;
   return query select prior.id,false; return;
 end if;
 insert into public.eco_litter_spots(user_id,client_nonce,city,latitude,longitude,waste_type,approx_count,drive_file_id,media_type,sha256)
 values(p_actor,p_nonce,p_city,p_lat,p_lng,p_waste_type,p_count,p_file_id,p_media_type,p_hash) returning id into new_id;
 begin
   insert into public.eco_photo_fingerprints(sha256) values(p_hash);
 exception when unique_violation then raise exception 'duplicate_photo';
 end;
 return query select new_id,true;
end $$;
revoke all on function public.eco_create_litter_spot(uuid,uuid,text,numeric,numeric,text,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.eco_create_litter_spot(uuid,uuid,text,numeric,numeric,text,integer,text,text,text) to service_role;

create function public.eco_moderate_litter_spot(p_actor uuid,p_spot uuid,p_verdict text)
returns void language plpgsql security invoker set search_path=pg_catalog, public as $$
begin
 if not exists(select 1 from public.eco_profiles where user_id=p_actor and is_admin and not is_blocked) then raise exception 'forbidden'; end if;
 if p_verdict is null or p_verdict not in ('approved','rejected') then raise exception 'invalid_spot'; end if;
 update public.eco_litter_spots set status=p_verdict,decided_at=now() where id=p_spot and status='pending';
 if not found then raise exception 'already_decided'; end if;
end $$;
revoke all on function public.eco_moderate_litter_spot(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.eco_moderate_litter_spot(uuid,uuid,text) to service_role;
