-- Atomic creation of a cleanup report and all three private photo references.
-- The application server must derive p_actor from a verified Supabase session.
create function public.eco_create_report(
  p_actor uuid, p_nonce uuid, p_city text, p_count integer,
  p_file_ids text[], p_media_types text[]
) returns table(report_id uuid, created boolean)
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare existing public.eco_reports%rowtype; new_id uuid; kinds text[] := array['before','after','disposal']; i integer;
begin
  if p_nonce is null or p_city is null or p_city not in ('Adana','Aydın','İzmir') or p_count is null or p_count not between 1 and 100 then
    raise exception 'invalid_report';
  end if;
  if coalesce(array_length(p_file_ids,1),0) <> 3 or coalesce(array_length(p_media_types,1),0) <> 3 then
    raise exception 'invalid_photos';
  end if;
  for i in 1..3 loop
    if p_file_ids[i] is null or p_file_ids[i] !~ '^[A-Za-z0-9_-]{10,200}$' or p_media_types[i] is null or p_media_types[i] not in ('image/jpeg','image/png','image/webp') then
      raise exception 'invalid_photos';
    end if;
  end loop;
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'forbidden'; end if;
  select * into existing from public.eco_reports where user_id=p_actor and client_nonce=p_nonce;
  if found then
    if existing.city <> p_city or existing.claimed_count <> p_count then raise exception 'idempotency_conflict'; end if;
    if (select count(*) from public.eco_report_photos rp where rp.report_id=existing.id) <> 3 then raise exception 'incomplete_existing_report'; end if;
    return query select existing.id, false;
    return;
  end if;
  insert into public.eco_reports(user_id,client_nonce,city,claimed_count,ai_status,ai_suggestions)
    values(p_actor,p_nonce,p_city,p_count,'unavailable','[]'::jsonb) returning id into new_id;
  for i in 1..3 loop
    insert into public.eco_report_photos(report_id,kind,drive_file_id,media_type)
      values(new_id,kinds[i],p_file_ids[i],p_media_types[i]);
  end loop;
  return query select new_id, true;
end $$;
revoke all on function public.eco_create_report(uuid,uuid,text,integer,text[],text[]) from public,anon,authenticated;
grant execute on function public.eco_create_report(uuid,uuid,text,integer,text[],text[]) to service_role;
