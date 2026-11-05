-- Device-reported location is a review signal, not a trusted attestation.
-- Existing reports remain readable and have null location metadata.
alter table public.eco_reports
  add column waste_type text check (waste_type is null or waste_type in ('plastic','glass','metal','paper','mixed','other')),
  add column latitude numeric(9,6) check (latitude is null or latitude between -90 and 90),
  add column longitude numeric(9,6) check (longitude is null or longitude between -180 and 180),
  add column geo_evidence jsonb check (geo_evidence is null or jsonb_typeof(geo_evidence)='object');
alter table public.eco_litter_spots
  add column geo_evidence jsonb check (geo_evidence is null or jsonb_typeof(geo_evidence)='object');

-- Wrap the existing atomic, duplicate-protected transaction. Each coordinate
-- payload is validated by the trusted API before this service-only RPC.
create function public.eco_create_report_geo(
  p_actor uuid,p_nonce uuid,p_city text,p_count integer,p_file_ids text[],p_media_types text[],p_hashes text[],
  p_type text,p_lat numeric,p_lng numeric,p_geo jsonb
) returns table(report_id uuid,created boolean)
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result record; previous public.eco_reports%rowtype; i integer; kinds text[]:=array['before','after','disposal'];
begin
  if p_type is null or p_type not in ('plastic','glass','metal','paper','mixed','other')
     or p_lat is null or p_lat not between -90 and 90 or p_lng is null or p_lng not between -180 and 180
     or p_geo is null or jsonb_typeof(p_geo)<>'object' or pg_column_size(p_geo)>8192
     or (case when jsonb_typeof(p_geo->'photos')='array' then jsonb_array_length(p_geo->'photos') else -1 end)<>3
  then raise exception 'invalid_location'; end if;
  select * into result from public.eco_create_report_with_hashes(p_actor,p_nonce,p_city,p_count,p_file_ids,p_media_types,p_hashes);
  if result.created then
    update public.eco_reports set waste_type=p_type,latitude=p_lat,longitude=p_lng,geo_evidence=p_geo where id=result.report_id;
  else
    select * into previous from public.eco_reports where id=result.report_id;
    if previous.waste_type is distinct from p_type or previous.latitude is distinct from round(p_lat,6)
       or previous.longitude is distinct from round(p_lng,6) or previous.geo_evidence is distinct from p_geo
    then raise exception 'idempotency_conflict'; end if;
    for i in 1..3 loop
      if not exists(select 1 from public.eco_report_photos where eco_report_photos.report_id=result.report_id and kind=kinds[i] and sha256=p_hashes[i])
      then raise exception 'idempotency_conflict'; end if;
    end loop;
  end if;
  return query select result.report_id,result.created;
end $$;
revoke all on function public.eco_create_report_geo(uuid,uuid,text,integer,text[],text[],text[],text,numeric,numeric,jsonb) from public,anon,authenticated;
grant execute on function public.eco_create_report_geo(uuid,uuid,text,integer,text[],text[],text[],text,numeric,numeric,jsonb) to service_role;

create function public.eco_create_litter_spot_geo(
  p_actor uuid,p_nonce uuid,p_city text,p_lat numeric,p_lng numeric,p_waste_type text,p_count integer,
  p_file_id text,p_media_type text,p_hash text,p_geo jsonb
) returns table(spot_id uuid,created boolean)
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result record; previous public.eco_litter_spots%rowtype;
begin
  if p_geo is null or jsonb_typeof(p_geo)<>'object' or pg_column_size(p_geo)>8192
     or (case when jsonb_typeof(p_geo->'photos')='array' then jsonb_array_length(p_geo->'photos') else -1 end)<>1
  then raise exception 'invalid_location'; end if;
  select * into result from public.eco_create_litter_spot(p_actor,p_nonce,p_city,p_lat,p_lng,p_waste_type,p_count,p_file_id,p_media_type,p_hash);
  if result.created then
    update public.eco_litter_spots set geo_evidence=p_geo where id=result.spot_id;
  else
    select * into previous from public.eco_litter_spots where id=result.spot_id;
    if previous.geo_evidence is distinct from p_geo then raise exception 'idempotency_conflict'; end if;
  end if;
  return query select result.spot_id,result.created;
end $$;
revoke all on function public.eco_create_litter_spot_geo(uuid,uuid,text,numeric,numeric,text,integer,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.eco_create_litter_spot_geo(uuid,uuid,text,numeric,numeric,text,integer,text,text,text,jsonb) to service_role;
