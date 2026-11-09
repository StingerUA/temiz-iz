-- Public home announcements with administrator-only writes.
create table public.eco_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  description text not null default '' check (length(description) <= 1000),
  link_url text check (link_url is null or link_url ~ '^https://'),
  media_drive_file_id text not null check (media_drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  media_type text not null check (media_type in ('image/jpeg','image/png','image/webp','video/mp4','video/webm')),
  media_size integer not null check (media_size between 1 and 52428800),
  active boolean not null default false,
  sort_order integer not null default 0 check (sort_order between -10000 and 10000),
  created_by uuid references public.eco_profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create index eco_announcements_public_order_idx
  on public.eco_announcements (sort_order asc, created_at desc)
  where active = true;

alter table public.eco_announcements enable row level security;
revoke all on public.eco_announcements from public, anon, authenticated;
grant all on public.eco_announcements to service_role;

create or replace function public.eco_public_announcements()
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
security definer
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
