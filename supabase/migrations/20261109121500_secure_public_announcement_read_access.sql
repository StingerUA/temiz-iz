-- Expose only published announcement fields; keep private Drive identifiers inaccessible.
drop function public.eco_public_announcements();

create policy "Published announcements are publicly readable"
  on public.eco_announcements
  for select
  to anon, authenticated
  using (active = true);

grant select (id, title, description, link_url, media_type, active, sort_order, created_at)
  on public.eco_announcements to anon, authenticated;

create function public.eco_public_announcements()
returns table (
  id uuid,
  title text,
  description text,
  link_url text,
  media_type text,
  sort_order integer
)
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select a.id, a.title, a.description, a.link_url, a.media_type, a.sort_order
  from public.eco_announcements a
  where a.active = true
  order by a.sort_order asc, a.created_at desc
  limit 12
$$;

revoke all on function public.eco_public_announcements() from public;
grant execute on function public.eco_public_announcements() to anon, authenticated;
