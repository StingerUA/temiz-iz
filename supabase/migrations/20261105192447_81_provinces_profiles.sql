-- Expand all city constraints atomically to the 81 Turkish provinces.
-- Existing profile, report, partner, and litter-spot rows are preserved.
create table public.eco_provinces (
 code smallint primary key check (code between 1 and 81),
 name text not null unique,
 latitude numeric(9,5) not null,
 longitude numeric(9,5) not null
);
insert into public.eco_provinces(code,name,latitude,longitude) values
 (1,'Adana',36.9914,35.3308),
 (2,'Adıyaman',37.7636,38.2773),
 (3,'Afyonkarahisar',38.7569,30.5387),
 (4,'Ağrı',39.7191,43.0506),
 (5,'Amasya',40.6565,35.8373),
 (6,'Ankara',39.9334,32.8597),
 (7,'Antalya',36.8969,30.7133),
 (8,'Artvin',41.1809,41.8208),
 (9,'Aydın',37.838,27.8456),
 (10,'Balıkesir',39.6533,27.8903),
 (11,'Bilecik',40.1426,29.9793),
 (12,'Bingöl',38.8855,40.4966),
 (13,'Bitlis',38.4006,42.1095),
 (14,'Bolu',40.7325,31.6082),
 (15,'Burdur',37.7183,30.2823),
 (16,'Bursa',40.1885,29.061),
 (17,'Çanakkale',40.1467,26.4086),
 (18,'Çankırı',40.6002,33.6162),
 (19,'Çorum',40.5499,34.9537),
 (20,'Denizli',37.783,29.0963),
 (21,'Diyarbakır',37.925,40.211),
 (22,'Edirne',41.6771,26.5557),
 (23,'Elazığ',38.6748,39.2225),
 (24,'Erzincan',39.7468,39.4911),
 (25,'Erzurum',39.9055,41.2658),
 (26,'Eskişehir',39.7667,30.5256),
 (27,'Gaziantep',37.066,37.3781),
 (28,'Giresun',40.9175,38.3927),
 (29,'Gümüşhane',40.4608,39.4803),
 (30,'Hakkari',37.5774,43.7368),
 (31,'Hatay',36.2023,36.1613),
 (32,'Isparta',37.7626,30.5537),
 (33,'Mersin',36.8121,34.6415),
 (34,'İstanbul',41.0082,28.9784),
 (35,'İzmir',38.4237,27.1428),
 (36,'Kars',40.6013,43.0975),
 (37,'Kastamonu',41.3766,33.7765),
 (38,'Kayseri',38.7205,35.4826),
 (39,'Kırklareli',41.7355,27.2244),
 (40,'Kırşehir',39.1461,34.1595),
 (41,'Kocaeli',40.7654,29.9408),
 (42,'Konya',37.8746,32.4932),
 (43,'Kütahya',39.42,29.9857),
 (44,'Malatya',38.3554,38.3335),
 (45,'Manisa',38.614,27.4296),
 (46,'Kahramanmaraş',37.5753,36.9228),
 (47,'Mardin',37.3129,40.734),
 (48,'Muğla',37.2154,28.3634),
 (49,'Muş',38.7346,41.491),
 (50,'Nevşehir',38.6247,34.7142),
 (51,'Niğde',37.9698,34.6766),
 (52,'Ordu',40.9862,37.8797),
 (53,'Rize',41.0255,40.5177),
 (54,'Sakarya',40.7889,30.406),
 (55,'Samsun',41.2797,36.3361),
 (56,'Siirt',37.9274,41.942),
 (57,'Sinop',42.028,35.1517),
 (58,'Sivas',39.7505,37.015),
 (59,'Tekirdağ',40.9781,27.5117),
 (60,'Tokat',40.3235,36.5522),
 (61,'Trabzon',41.0027,39.7168),
 (62,'Tunceli',39.1062,39.5483),
 (63,'Şanlıurfa',37.1674,38.7955),
 (64,'Uşak',38.6742,29.4059),
 (65,'Van',38.5012,43.373),
 (66,'Yozgat',39.821,34.8086),
 (67,'Zonguldak',41.4535,31.7894),
 (68,'Aksaray',38.3686,34.0297),
 (69,'Bayburt',40.2603,40.228),
 (70,'Karaman',37.181,33.2222),
 (71,'Kırıkkale',39.8398,33.5089),
 (72,'Batman',37.8895,41.1293),
 (73,'Şırnak',37.519,42.4537),
 (74,'Bartın',41.6376,32.3338),
 (75,'Ardahan',41.113,42.7023),
 (76,'Iğdır',39.9201,44.0436),
 (77,'Yalova',40.6549,29.2842),
 (78,'Karabük',41.1956,32.6227),
 (79,'Kilis',36.7165,37.1147),
 (80,'Osmaniye',37.0746,36.2464),
 (81,'Düzce',40.8387,31.1626);
alter table public.eco_provinces enable row level security;
revoke all on public.eco_provinces from public,anon,authenticated;
grant select,insert,update,delete on public.eco_provinces to service_role;
create function public.eco_is_province(p_name text)
returns boolean language sql stable security invoker set search_path=pg_catalog,public
as $$ select exists(select 1 from public.eco_provinces where name=p_name) $$;
revoke all on function public.eco_is_province(text) from public,anon,authenticated;
grant execute on function public.eco_is_province(text) to service_role;
alter table public.eco_profiles drop constraint eco_profiles_city_check;
alter table public.eco_profiles add constraint eco_profiles_city_check check (city in ('Adana','Adıyaman','Afyonkarahisar','Ağrı','Amasya','Ankara','Antalya','Artvin','Aydın','Balıkesir','Bilecik','Bingöl','Bitlis','Bolu','Burdur','Bursa','Çanakkale','Çankırı','Çorum','Denizli','Diyarbakır','Edirne','Elazığ','Erzincan','Erzurum','Eskişehir','Gaziantep','Giresun','Gümüşhane','Hakkari','Hatay','Isparta','Mersin','İstanbul','İzmir','Kars','Kastamonu','Kayseri','Kırklareli','Kırşehir','Kocaeli','Konya','Kütahya','Malatya','Manisa','Kahramanmaraş','Mardin','Muğla','Muş','Nevşehir','Niğde','Ordu','Rize','Sakarya','Samsun','Siirt','Sinop','Sivas','Tekirdağ','Tokat','Trabzon','Tunceli','Şanlıurfa','Uşak','Van','Yozgat','Zonguldak','Aksaray','Bayburt','Karaman','Kırıkkale','Batman','Şırnak','Bartın','Ardahan','Iğdır','Yalova','Karabük','Kilis','Osmaniye','Düzce'));
alter table public.eco_reports drop constraint eco_reports_city_check;
alter table public.eco_reports add constraint eco_reports_city_check check (city in ('Adana','Adıyaman','Afyonkarahisar','Ağrı','Amasya','Ankara','Antalya','Artvin','Aydın','Balıkesir','Bilecik','Bingöl','Bitlis','Bolu','Burdur','Bursa','Çanakkale','Çankırı','Çorum','Denizli','Diyarbakır','Edirne','Elazığ','Erzincan','Erzurum','Eskişehir','Gaziantep','Giresun','Gümüşhane','Hakkari','Hatay','Isparta','Mersin','İstanbul','İzmir','Kars','Kastamonu','Kayseri','Kırklareli','Kırşehir','Kocaeli','Konya','Kütahya','Malatya','Manisa','Kahramanmaraş','Mardin','Muğla','Muş','Nevşehir','Niğde','Ordu','Rize','Sakarya','Samsun','Siirt','Sinop','Sivas','Tekirdağ','Tokat','Trabzon','Tunceli','Şanlıurfa','Uşak','Van','Yozgat','Zonguldak','Aksaray','Bayburt','Karaman','Kırıkkale','Batman','Şırnak','Bartın','Ardahan','Iğdır','Yalova','Karabük','Kilis','Osmaniye','Düzce'));
alter table public.eco_partners drop constraint eco_partners_city_check;
alter table public.eco_partners add constraint eco_partners_city_check check (city in ('Adana','Adıyaman','Afyonkarahisar','Ağrı','Amasya','Ankara','Antalya','Artvin','Aydın','Balıkesir','Bilecik','Bingöl','Bitlis','Bolu','Burdur','Bursa','Çanakkale','Çankırı','Çorum','Denizli','Diyarbakır','Edirne','Elazığ','Erzincan','Erzurum','Eskişehir','Gaziantep','Giresun','Gümüşhane','Hakkari','Hatay','Isparta','Mersin','İstanbul','İzmir','Kars','Kastamonu','Kayseri','Kırklareli','Kırşehir','Kocaeli','Konya','Kütahya','Malatya','Manisa','Kahramanmaraş','Mardin','Muğla','Muş','Nevşehir','Niğde','Ordu','Rize','Sakarya','Samsun','Siirt','Sinop','Sivas','Tekirdağ','Tokat','Trabzon','Tunceli','Şanlıurfa','Uşak','Van','Yozgat','Zonguldak','Aksaray','Bayburt','Karaman','Kırıkkale','Batman','Şırnak','Bartın','Ardahan','Iğdır','Yalova','Karabük','Kilis','Osmaniye','Düzce'));
alter table public.eco_litter_spots drop constraint eco_litter_spots_city_check;
alter table public.eco_litter_spots add constraint eco_litter_spots_city_check check (city in ('Adana','Adıyaman','Afyonkarahisar','Ağrı','Amasya','Ankara','Antalya','Artvin','Aydın','Balıkesir','Bilecik','Bingöl','Bitlis','Bolu','Burdur','Bursa','Çanakkale','Çankırı','Çorum','Denizli','Diyarbakır','Edirne','Elazığ','Erzincan','Erzurum','Eskişehir','Gaziantep','Giresun','Gümüşhane','Hakkari','Hatay','Isparta','Mersin','İstanbul','İzmir','Kars','Kastamonu','Kayseri','Kırklareli','Kırşehir','Kocaeli','Konya','Kütahya','Malatya','Manisa','Kahramanmaraş','Mardin','Muğla','Muş','Nevşehir','Niğde','Ordu','Rize','Sakarya','Samsun','Siirt','Sinop','Sivas','Tekirdağ','Tokat','Trabzon','Tunceli','Şanlıurfa','Uşak','Van','Yozgat','Zonguldak','Aksaray','Bayburt','Karaman','Kırıkkale','Batman','Şırnak','Bartın','Ardahan','Iğdır','Yalova','Karabük','Kilis','Osmaniye','Düzce'));

-- These legacy atomic functions explicitly checked only the three pilot cities.
-- Replace their validation while preserving existing security, locking and idempotency.
create or replace function public.eco_create_report(
  p_actor uuid, p_nonce uuid, p_city text, p_count integer,
  p_file_ids text[], p_media_types text[]
) returns table(report_id uuid, created boolean)
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare existing public.eco_reports%rowtype; new_id uuid; kinds text[] := array['before','after','disposal']; i integer;
begin
  if p_nonce is null or p_city is null or not public.eco_is_province(p_city) or p_count is null or p_count not between 1 and 100 then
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

create or replace function public.eco_create_litter_spot(
 p_actor uuid,p_nonce uuid,p_city text,p_lat numeric,p_lng numeric,p_waste_type text,
 p_count integer,p_file_id text,p_media_type text,p_hash text
) returns table(spot_id uuid,created boolean)
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare prior public.eco_litter_spots%rowtype; new_id uuid;
begin
 if p_actor is null or p_nonce is null or p_city is null or not public.eco_is_province(p_city) or p_lat is null or p_lng is null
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


-- User-facing profile details; images remain private and are served only to their owner.
alter table public.eco_profiles
 add column bio text not null default '' check(length(bio)<=500),
 add column avatar_drive_file_id text check(avatar_drive_file_id is null or avatar_drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
 add column avatar_media_type text check(avatar_media_type is null or avatar_media_type in ('image/jpeg','image/png','image/webp')),
 add column avatar_updated_at timestamptz;
