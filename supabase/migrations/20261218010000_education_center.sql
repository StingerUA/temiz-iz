-- YULA education centre. Additive: it only widens one existing check so that
-- education credits can be recorded in the same points ledger.
-- Every function is executable by service_role only; p_actor always comes from
-- a session verified by the eco-edu Edge Function.
alter table public.eco_ledger drop constraint eco_ledger_event_type_check;
alter table public.eco_ledger add constraint eco_ledger_event_type_check
  check (event_type in ('cleanup','review','voucher','adjustment','referral','education'));

create table public.eco_edu_media (
  id uuid primary key default gen_random_uuid(),
  drive_file_id text not null check (drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  media_type text not null check (media_type in ('image/jpeg','image/png','image/webp','video/mp4','video/webm')),
  media_size integer not null check (media_size between 1 and 52428800),
  created_by uuid references public.eco_profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.eco_edu_modules (
  id uuid primary key default gen_random_uuid(),
  position integer not null default 0,
  title text not null check (length(title) between 1 and 160),
  summary text not null default '' check (length(summary) <= 600),
  icon text not null default 'leaf' check (icon ~ '^[a-z]{2,20}$'),
  cover_id uuid references public.eco_edu_media(id) on delete set null,
  points integer not null default 20 check (points between 0 and 100),
  published boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.eco_edu_lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.eco_edu_modules(id) on delete cascade,
  kind text not null check (kind in ('article','video')),
  position integer not null default 0,
  title text not null check (length(title) between 1 and 160),
  intro text not null default '' check (length(intro) <= 1000),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks)='array'),
  cover_id uuid references public.eco_edu_media(id) on delete set null,
  video_url text check (video_url is null or (length(video_url)<=500 and video_url ~ '^https://')),
  video_id uuid references public.eco_edu_media(id) on delete set null,
  points integer not null default 20 check (points between 0 and 100),
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.eco_edu_questions (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.eco_edu_modules(id) on delete cascade,
  lesson_id uuid references public.eco_edu_lessons(id) on delete cascade, -- null: end-of-module test
  kind text not null check (kind in ('choice','tf','match','image','scenario')),
  position integer not null default 0,
  prompt text not null check (length(prompt) between 1 and 600),
  data jsonb not null,
  explanation text not null default '' check (length(explanation) <= 1000),
  media_id uuid references public.eco_edu_media(id) on delete set null,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index eco_edu_lessons_module_idx on public.eco_edu_lessons(module_id,position);
create index eco_edu_questions_module_idx on public.eco_edu_questions(module_id,lesson_id,position);

create table public.eco_edu_progress (
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  lesson_id uuid not null references public.eco_edu_lessons(id) on delete cascade,
  started_at timestamptz not null default now(),
  opened_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key(user_id,lesson_id)
);
create table public.eco_edu_solved (
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  question_id uuid not null references public.eco_edu_questions(id) on delete cascade,
  attempts integer not null default 0,
  solved_at timestamptz,
  primary key(user_id,question_id)
);
create table public.eco_edu_completions (
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  module_id uuid not null references public.eco_edu_modules(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key(user_id,module_id)
);
create table public.eco_edu_days (
  user_id uuid not null references public.eco_profiles(user_id) on delete cascade,
  day date not null,
  lessons integer not null default 0,
  seconds integer not null default 0,
  last_ping timestamptz,
  primary key(user_id,day)
);
create table public.eco_edu_settings (
  user_id uuid primary key references public.eco_profiles(user_id) on delete cascade,
  daily_goal integer not null default 1 check (daily_goal between 1 and 5)
);

do $$ declare t text; begin
  foreach t in array array['media','modules','lessons','questions','progress','solved','completions','days','settings'] loop
    execute format('alter table public.eco_edu_%s enable row level security',t);
    execute format('revoke all on public.eco_edu_%s from public,anon,authenticated',t);
    execute format('grant all on public.eco_edu_%s to service_role',t);
  end loop;
end $$;

create function public.eco_edu_today() returns date language sql stable set search_path=pg_catalog as
$$ select (now() at time zone 'Europe/Istanbul')::date $$;

create function public.eco_edu_member(p_actor uuid) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and not is_blocked) then raise exception 'profile_required'; end if;
end $$;

-- A module opens once the visible module before it is finished.
create function public.eco_edu_open(p_actor uuid,p_module uuid) returns boolean
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare m public.eco_edu_modules%rowtype; before_id uuid;
begin
  select * into m from public.eco_edu_modules where id=p_module and published and active;
  if not found then return false; end if;
  if exists(select 1 from public.eco_edu_completions where user_id=p_actor and module_id=p_module) then return true; end if;
  select id into before_id from public.eco_edu_modules
    where published and active and (position,created_at,id)<(m.position,m.created_at,m.id)
    order by position desc,created_at desc,id desc limit 1;
  return before_id is null or exists(select 1 from public.eco_edu_completions where user_id=p_actor and module_id=before_id);
end $$;

create function public.eco_edu_streak(p_actor uuid) returns jsonb
language sql stable security invoker set search_path=pg_catalog,public as $$
  with d as (select day,day-(row_number() over(order by day))::integer as grp from public.eco_edu_days where user_id=p_actor and lessons>0),
  g as (select max(day) as last,count(*)::integer as n from d group by grp)
  select jsonb_build_object('current',coalesce((select n from g where last>=public.eco_edu_today()-1 order by last desc limit 1),0),
    'best',coalesce((select max(n) from g),0))
$$;

create function public.eco_edu_overview(p_actor uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  perform public.eco_edu_member(p_actor);
  with m as (
    select x.*,public.eco_edu_open(p_actor,x.id) as open,
      exists(select 1 from public.eco_edu_completions c where c.user_id=p_actor and c.module_id=x.id) as done
    from public.eco_edu_modules x where x.published and x.active
  ), l as (
    select s.*,(g.completed_at is not null) as done from public.eco_edu_lessons s join m on m.id=s.module_id
      left join public.eco_edu_progress g on g.lesson_id=s.id and g.user_id=p_actor where s.published
  ), per as (
    select m.id,(select count(*) from l where l.module_id=m.id)+1 as steps,
      (select count(*) from l where l.module_id=m.id and l.done)+m.done::integer as finished,
      coalesce((select sum(e.halfpoints) from public.eco_ledger e where e.user_id=p_actor and e.event_type='education'
        and (e.source_id=m.id or e.source_id in (select id from l where l.module_id=m.id))),0)/2.0 as earned from m
  )
  select jsonb_build_object(
    'modules',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'summary',m.summary,'icon',m.icon,'cover_id',m.cover_id,'points',m.points,
       'state',case when m.done then 'done' when m.open then 'open' else 'locked' end,
       'percent',case when per.steps=0 then 0 else floor(100.0*per.finished/per.steps) end,'earned',per.earned,
       'questions',(select count(*) from public.eco_edu_questions q where q.module_id=m.id and q.lesson_id is null and q.published),
       'lessons',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'kind',l.kind,'title',l.title,'intro',l.intro,'cover_id',l.cover_id,'points',l.points,'done',l.done) order by l.position,l.created_at,l.id) from l where l.module_id=m.id),'[]'::jsonb)
      ) order by m.position,m.created_at,m.id) from m join per on per.id=m.id),'[]'::jsonb),
    'stats',jsonb_build_object(
      'modules_done',(select count(*) from m where done),'modules_total',(select count(*) from m),
      'articles',(select count(*) from l where kind='article' and done),'videos',(select count(*) from l where kind='video' and done),
      'tests',(select count(*) from m where done),
      'points',(select coalesce(sum(halfpoints),0)/2.0 from public.eco_ledger where user_id=p_actor and event_type='education'),
      'seconds',(select coalesce(sum(seconds),0) from public.eco_edu_days where user_id=p_actor),
      'percent',coalesce((select floor(100.0*sum(finished)/nullif(sum(steps),0)) from per),0),
      'streak',public.eco_edu_streak(p_actor),
      'goal',coalesce((select daily_goal from public.eco_edu_settings where user_id=p_actor),1),
      'today',coalesce((select lessons from public.eco_edu_days where user_id=p_actor and day=public.eco_edu_today()),0),
      'week',(select jsonb_agg(jsonb_build_object('day',d::date,'lessons',coalesce(y.lessons,0)) order by d)
        from generate_series(public.eco_edu_today()-6,public.eco_edu_today(),interval '1 day') d
        left join public.eco_edu_days y on y.user_id=p_actor and y.day=d::date))
  ) into result;
  return result;
end $$;

-- Never sends the answer to the learner: pairs are shuffled, keys are dropped.
create function public.eco_edu_public_questions(p_actor uuid,p_module uuid,p_lesson uuid) returns jsonb
language sql stable security invoker set search_path=pg_catalog,public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'kind',q.kind,'prompt',q.prompt,'media_id',q.media_id,
    'solved',exists(select 1 from public.eco_edu_solved s where s.user_id=p_actor and s.question_id=q.id and s.solved_at is not null),
    'options',q.data->'options',
    'left',(select jsonb_agg(p->0 order by o) from jsonb_array_elements(q.data->'pairs') with ordinality t(p,o)),
    'right',(select jsonb_agg(p->1 order by md5(q.id::text||(p->>1))) from jsonb_array_elements(q.data->'pairs') p)
  ) order by q.position,q.created_at,q.id),'[]'::jsonb)
  from public.eco_edu_questions q where q.published and q.module_id=p_module and q.lesson_id is not distinct from p_lesson
$$;

create function public.eco_edu_lesson(p_actor uuid,p_lesson uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare l public.eco_edu_lessons%rowtype; done boolean;
begin
  perform public.eco_edu_member(p_actor);
  select * into l from public.eco_edu_lessons where id=p_lesson and published;
  if not found then raise exception 'not_found'; end if;
  if not public.eco_edu_open(p_actor,l.module_id) then raise exception 'module_locked'; end if;
  insert into public.eco_edu_progress(user_id,lesson_id) values(p_actor,p_lesson)
    on conflict(user_id,lesson_id) do update set opened_at=now() returning completed_at is not null into done;
  return jsonb_build_object('id',l.id,'module_id',l.module_id,'kind',l.kind,'title',l.title,'intro',l.intro,'blocks',l.blocks,'cover_id',l.cover_id,
    'video_url',l.video_url,'video_id',l.video_id,'points',l.points,'done',done,'questions',public.eco_edu_public_questions(p_actor,l.module_id,l.id));
end $$;

create function public.eco_edu_test(p_actor uuid,p_module uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.eco_edu_member(p_actor);
  if not public.eco_edu_open(p_actor,p_module) then raise exception 'module_locked'; end if;
  return jsonb_build_object('questions',public.eco_edu_public_questions(p_actor,p_module,null));
end $$;

create function public.eco_edu_answer(p_actor uuid,p_question uuid,p_answer jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare q public.eco_edu_questions%rowtype; ok boolean; solution jsonb;
begin
  perform public.eco_edu_member(p_actor);
  select * into q from public.eco_edu_questions where id=p_question and published;
  if not found then raise exception 'not_found'; end if;
  if not public.eco_edu_open(p_actor,q.module_id) then raise exception 'module_locked'; end if;
  if q.kind='match' then select jsonb_agg(p->1 order by o) into solution from jsonb_array_elements(q.data->'pairs') with ordinality t(p,o);
  else solution:=q.data->'correct'; end if;
  ok:=coalesce(solution=p_answer,false);
  insert into public.eco_edu_solved(user_id,question_id,attempts,solved_at) values(p_actor,p_question,1,case when ok then now() end)
    on conflict(user_id,question_id) do update set attempts=public.eco_edu_solved.attempts+1,solved_at=coalesce(public.eco_edu_solved.solved_at,excluded.solved_at);
  return jsonb_build_object('correct',ok,'solution',solution,'explanation',q.explanation);
end $$;

create function public.eco_edu_unsolved(p_actor uuid,p_module uuid,p_lesson uuid) returns boolean
language sql stable security invoker set search_path=pg_catalog,public as $$
  select exists(select 1 from public.eco_edu_questions q where q.published and q.module_id=p_module and q.lesson_id is not distinct from p_lesson
    and not exists(select 1 from public.eco_edu_solved s where s.user_id=p_actor and s.question_id=q.id and s.solved_at is not null))
$$;

-- The ledger's unique(user_id,event_type,source_id) is what makes repeats free.
create function public.eco_edu_credit(p_actor uuid,p_source uuid,p_points integer) returns integer
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare added integer;
begin
  if p_points<1 then return 0; end if;
  insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values(p_actor,'education',p_source,p_points*2)
    on conflict(user_id,event_type,source_id) do nothing;
  get diagnostics added=row_count;
  return added*p_points;
end $$;

create function public.eco_edu_finish_lesson(p_actor uuid,p_lesson uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare l public.eco_edu_lessons%rowtype; g public.eco_edu_progress%rowtype; gained integer:=0;
begin
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'profile_required'; end if;
  select * into l from public.eco_edu_lessons where id=p_lesson and published;
  if not found then raise exception 'not_found'; end if;
  if not public.eco_edu_open(p_actor,l.module_id) then raise exception 'module_locked'; end if;
  select * into g from public.eco_edu_progress where user_id=p_actor and lesson_id=p_lesson;
  if not found or g.opened_at>now()-interval '15 seconds' then raise exception 'too_fast'; end if;
  if public.eco_edu_unsolved(p_actor,l.module_id,l.id) then raise exception 'activity_incomplete'; end if;
  if g.completed_at is null then
    update public.eco_edu_progress set completed_at=now() where user_id=p_actor and lesson_id=p_lesson;
    gained:=public.eco_edu_credit(p_actor,p_lesson,l.points);
  end if;
  -- A fresh opening is needed before the same lesson counts towards the day again.
  update public.eco_edu_progress set opened_at=now() where user_id=p_actor and lesson_id=p_lesson;
  insert into public.eco_edu_days(user_id,day,lessons) values(p_actor,public.eco_edu_today(),1)
    on conflict(user_id,day) do update set lessons=public.eco_edu_days.lessons+1;
  return jsonb_build_object('points',gained,'first',g.completed_at is null);
end $$;

create function public.eco_edu_finish_module(p_actor uuid,p_module uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare m public.eco_edu_modules%rowtype; added integer; gained integer:=0; next_module jsonb;
begin
  perform 1 from public.eco_profiles where user_id=p_actor and not is_blocked for update;
  if not found then raise exception 'profile_required'; end if;
  select * into m from public.eco_edu_modules where id=p_module;
  if not public.eco_edu_open(p_actor,p_module) then raise exception 'module_locked'; end if;
  if not exists(select 1 from public.eco_edu_lessons l join public.eco_edu_progress g on g.lesson_id=l.id and g.user_id=p_actor and g.completed_at is not null
      where l.module_id=p_module and l.kind='article') then raise exception 'article_required'; end if;
  if exists(select 1 from public.eco_edu_lessons l where l.module_id=p_module and l.kind='video' and l.published
      and not exists(select 1 from public.eco_edu_progress g where g.lesson_id=l.id and g.user_id=p_actor and g.completed_at is not null)) then raise exception 'video_required'; end if;
  if not exists(select 1 from public.eco_edu_questions where module_id=p_module and lesson_id is null and published)
     or public.eco_edu_unsolved(p_actor,p_module,null) then raise exception 'activity_incomplete'; end if;
  insert into public.eco_edu_completions(user_id,module_id) values(p_actor,p_module) on conflict do nothing;
  get diagnostics added=row_count;
  if added=1 then gained:=public.eco_edu_credit(p_actor,p_module,m.points); end if;
  select jsonb_build_object('id',x.id,'title',x.title,'icon',x.icon) into next_module from public.eco_edu_modules x
    where x.published and x.active and (x.position,x.created_at,x.id)>(m.position,m.created_at,m.id) order by x.position,x.created_at,x.id limit 1;
  return jsonb_build_object('points',gained,'first',added=1,'next',next_module);
end $$;

-- Time is capped by the server clock, so it cannot be inflated by the browser.
create function public.eco_edu_ping(p_actor uuid,p_seconds integer) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.eco_edu_member(p_actor);
  insert into public.eco_edu_days(user_id,day,seconds,last_ping) values(p_actor,public.eco_edu_today(),least(greatest(p_seconds,0),30),now())
  on conflict(user_id,day) do update set last_ping=now(),seconds=public.eco_edu_days.seconds+least(greatest(p_seconds,0),60,
    coalesce(extract(epoch from now()-public.eco_edu_days.last_ping)::integer,30));
end $$;

create function public.eco_edu_goal(p_actor uuid,p_goal integer) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.eco_edu_member(p_actor);
  if p_goal is null or p_goal not between 1 and 5 then raise exception 'invalid_input'; end if;
  insert into public.eco_edu_settings(user_id,daily_goal) values(p_actor,p_goal) on conflict(user_id) do update set daily_goal=excluded.daily_goal;
end $$;

create function public.eco_edu_media_get(p_actor uuid,p_media uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.eco_edu_member(p_actor);
  return (select jsonb_build_object('file',drive_file_id,'type',media_type,'size',media_size) from public.eco_edu_media where id=p_media);
end $$;

-- Starter content is sent once by an administrator from the app.
create table public.eco_edu_seeded (only_row boolean primary key default true check (only_row), seeded_at timestamptz not null default now());
alter table public.eco_edu_seeded enable row level security;
revoke all on public.eco_edu_seeded from public,anon,authenticated;
grant all on public.eco_edu_seeded to service_role;
create function public.eco_edu_seed(p_content jsonb) returns boolean
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare added integer;
begin
  insert into public.eco_edu_seeded default values on conflict do nothing;
  get diagnostics added=row_count;
  if added=0 then return false; end if;
  insert into public.eco_edu_modules(id,position,title,summary,icon,points,published)
    select (m->>'id')::uuid,n,m->>'title',m->>'summary',m->>'icon',(m->>'points')::integer,true from jsonb_array_elements(p_content) with ordinality x(m,n);
  insert into public.eco_edu_lessons(id,module_id,kind,position,title,intro,blocks,points,published)
    select (l->>'id')::uuid,(m->>'id')::uuid,l->>'kind',n,l->>'title',l->>'intro',l->'blocks',(l->>'points')::integer,(l->>'published')::boolean
    from jsonb_array_elements(p_content) m,jsonb_array_elements(m->'lessons') with ordinality x(l,n);
  insert into public.eco_edu_questions(id,module_id,lesson_id,kind,position,prompt,data,explanation)
    select (q->>'id')::uuid,(m->>'id')::uuid,null,q->>'kind',n,q->>'prompt',q->'data',q->>'explanation'
      from jsonb_array_elements(p_content) m,jsonb_array_elements(m->'questions') with ordinality x(q,n)
    union all select (q->>'id')::uuid,(m->>'id')::uuid,(l->>'id')::uuid,q->>'kind',n,q->>'prompt',q->'data',q->>'explanation'
      from jsonb_array_elements(p_content) m,jsonb_array_elements(m->'lessons') l,jsonb_array_elements(l->'questions') with ordinality x(q,n);
  return true;
end $$;

-- Administration ----------------------------------------------------------
create function public.eco_edu_admin(p_actor uuid) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from public.eco_profiles where user_id=p_actor and is_admin and not is_blocked) then raise exception 'forbidden'; end if;
end $$;

create function public.eco_edu_admin_tree(p_actor uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.eco_edu_admin(p_actor);
  return coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object(
    'finished',(select count(*) from public.eco_edu_completions c where c.module_id=m.id),
    'lessons',coalesce((select jsonb_agg(to_jsonb(l) order by l.position,l.created_at,l.id) from public.eco_edu_lessons l where l.module_id=m.id),'[]'::jsonb),
    'questions',coalesce((select jsonb_agg(to_jsonb(q) order by q.position,q.created_at,q.id) from public.eco_edu_questions q where q.module_id=m.id),'[]'::jsonb)
  ) order by m.position,m.created_at,m.id) from public.eco_edu_modules m),'[]'::jsonb);
end $$;

create function public.eco_edu_admin_save(p_actor uuid,p_kind text,p_id uuid,p_row jsonb) returns uuid
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare saved uuid; merged jsonb;
begin
  perform public.eco_edu_admin(p_actor);
  if p_kind='module' then
    select to_jsonb(x) into merged from public.eco_edu_modules x where id=p_id;
    if p_id is not null and merged is null then raise exception 'not_found'; end if;
    merged:=coalesce(merged,jsonb_build_object('id',gen_random_uuid(),'position',(select coalesce(max(position),0)+1 from public.eco_edu_modules),'summary','','icon','leaf','points',20,'published',false,'active',true,'created_at',now()))||(p_row-'id'-'created_at'-'position');
    insert into public.eco_edu_modules select * from jsonb_populate_record(null::public.eco_edu_modules,merged)
      on conflict(id) do update set title=excluded.title,summary=excluded.summary,icon=excluded.icon,cover_id=excluded.cover_id,points=excluded.points,published=excluded.published,active=excluded.active returning id into saved;
  elsif p_kind='lesson' then
    select to_jsonb(x) into merged from public.eco_edu_lessons x where id=p_id;
    if p_id is not null and merged is null then raise exception 'not_found'; end if;
    merged:=coalesce(merged,jsonb_build_object('id',gen_random_uuid(),'position',(select coalesce(max(position),0)+1 from public.eco_edu_lessons where module_id=(p_row->>'module_id')::uuid),'intro','','blocks','[]'::jsonb,'points',20,'published',false,'created_at',now())||jsonb_build_object('module_id',p_row->'module_id','kind',p_row->'kind'))||(p_row-'id'-'created_at'-'position'-'module_id'-'kind');
    if (merged->>'published')::boolean and merged->>'kind'='video' and merged->>'video_url' is null and merged->>'video_id' is null then raise exception 'video_missing'; end if;
    insert into public.eco_edu_lessons select * from jsonb_populate_record(null::public.eco_edu_lessons,merged)
      on conflict(id) do update set title=excluded.title,intro=excluded.intro,blocks=excluded.blocks,cover_id=excluded.cover_id,video_url=excluded.video_url,video_id=excluded.video_id,points=excluded.points,published=excluded.published returning id into saved;
  elsif p_kind='question' then
    select to_jsonb(x) into merged from public.eco_edu_questions x where id=p_id;
    if p_id is not null and merged is null then raise exception 'not_found'; end if;
    merged:=coalesce(merged,jsonb_build_object('id',gen_random_uuid(),'position',(select coalesce(max(position),0)+1 from public.eco_edu_questions where module_id=(p_row->>'module_id')::uuid),'explanation','','published',true,'created_at',now())||jsonb_build_object('module_id',p_row->'module_id','lesson_id',p_row->'lesson_id'))||(p_row-'id'-'created_at'-'position'-'module_id'-'lesson_id');
    if merged->>'lesson_id' is not null and not exists(select 1 from public.eco_edu_lessons where id=(merged->>'lesson_id')::uuid and module_id=(merged->>'module_id')::uuid) then raise exception 'invalid_input'; end if;
    insert into public.eco_edu_questions select * from jsonb_populate_record(null::public.eco_edu_questions,merged)
      on conflict(id) do update set kind=excluded.kind,prompt=excluded.prompt,data=excluded.data,explanation=excluded.explanation,media_id=excluded.media_id,published=excluded.published returning id into saved;
  else raise exception 'invalid_input'; end if;
  return saved;
end $$;

create function public.eco_edu_admin_order(p_actor uuid,p_kind text,p_ids uuid[]) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.eco_edu_admin(p_actor);
  if p_kind not in ('module','lesson','question') then raise exception 'invalid_input'; end if;
  execute format('update public.eco_edu_%ss t set position=o.n from unnest($1) with ordinality o(id,n) where t.id=o.id',p_kind) using p_ids;
end $$;

create function public.eco_edu_admin_delete(p_actor uuid,p_kind text,p_id uuid) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.eco_edu_admin(p_actor);
  if p_kind not in ('module','lesson','question') then raise exception 'invalid_input'; end if;
  execute format('delete from public.eco_edu_%ss where id=$1',p_kind) using p_id;
end $$;

create function public.eco_edu_admin_media(p_actor uuid,p_file text,p_type text,p_size integer) returns uuid
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare saved uuid;
begin
  perform public.eco_edu_admin(p_actor);
  insert into public.eco_edu_media(drive_file_id,media_type,media_size,created_by) values(p_file,p_type,p_size,p_actor) returning id into saved;
  return saved;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'eco\_edu\_%' loop
    execute format('revoke all on function %s from public,anon,authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
end $$;
