-- Anonymous, read-only discovery. Private user IDs, photos, unapproved entries
-- and monetary ledgers are never returned by these two curated functions.
-- Security definer allows safe catalog access without broad table SELECT grants.
create function public.eco_public_catalog()
returns jsonb language sql stable security definer
set search_path = pg_catalog, public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',offer.id,'title',offer.title,'description',offer.description,
    'value_kurus',offer.value_kurus,'price_halfpoints',offer.price_halfpoints,
    'available',offer.available,'terms',offer.terms,
    'has_image',offer.image_drive_file_id is not null,
    'partner',jsonb_build_object('name',partner.name,'city',partner.city)
  ) order by offer.created_at desc),'[]'::jsonb)
  from (select o.* from public.eco_offers o
    join public.eco_partners p on p.id=o.partner_id
    where o.active and o.available>0 and p.status='approved'
    order by o.created_at desc limit 100) offer
  join public.eco_partners partner on partner.id=offer.partner_id;
$$;
create function public.eco_public_spots()
returns jsonb language sql stable security definer
set search_path = pg_catalog, public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
     'id',s.id,'city',s.city,
     'latitude',s.latitude,'longitude',s.longitude,
     'waste_type',s.waste_type,'approx_count',s.approx_count
   )),'[]'::jsonb)
  from (select id,city,latitude,longitude,waste_type,approx_count
        from public.eco_litter_spots
        where status='approved'
        order by decided_at desc nulls last,created_at desc
        limit 500) s;
$$;
revoke all on function public.eco_public_catalog() from public,anon,authenticated;
revoke all on function public.eco_public_spots() from public,anon,authenticated;
grant execute on function public.eco_public_catalog() to anon,authenticated,service_role;
grant execute on function public.eco_public_spots() to anon,authenticated,service_role;
comment on function public.eco_public_catalog() is 'Curated anonymous marketplace catalog; no private partner owner IDs.';
comment on function public.eco_public_spots() is 'Only human-approved public litter map points; no private user IDs or evidence.';
