-- How many people come to the site, from where, and what they do there.
-- Marshall, 2027-01-02.
--
--   site_visits   one row per page looked at, and one per thing done that is
--                 worth counting (a tap on Telegram, a share, a booking sent).
--
-- Nothing in it says who anyone is. `visitor` is a scrambled code the site
-- makes from the address, the browser and the DAY with its own secret: the
-- same person is one visitor within a day, and somebody new tomorrow. The
-- address itself is never stored. No cookies are involved.
--
-- Written only by the site's own route (api/seen) with the service key,
-- through count_visit(). Read only in the Studio, through studio_visits(),
-- which checks the signed-in member's account.
--
-- RUN THE WHOLE FILE AT ONCE, including begin/commit, AFTER
-- 20261120120000_service_content.sql. It is re-runnable. Then record it:
--
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20270102120000', 'site_visits');

begin;

do $$
begin
  if to_regprocedure('public.studio_service_guard(uuid, text)') is null then
    raise exception 'Run 20261120120000_service_content.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table if not exists public.site_visits (
  id         uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  at         timestamptz not null default now(),
  -- The day in Tashkent: what the Studio's chart counts by.
  day        date not null,
  visitor    text not null,
  kind       text not null,
  -- Without the language: "/", "/about", "/albums/sara".
  path       text not null,
  -- What exactly: the channel of a share.
  detail     text,
  -- The site that sent them ("instagram", "google"), on a page view.
  source     text,
  locale     text not null,
  device     text not null,
  country    text,
  city       text,
  constraint site_visits_kind check (kind in ('view', 'telegram', 'instagram', 'share', 'download', 'samples', 'day', 'booked')),
  constraint site_visits_visitor check (visitor ~ '^[0-9a-f]{32}$'),
  constraint site_visits_path check (path ~ '^/' and char_length(path) <= 200),
  constraint site_visits_detail check (detail is null or char_length(detail) between 1 and 40),
  constraint site_visits_source check (source is null or char_length(source) between 1 and 80),
  constraint site_visits_locale check (locale in ('en', 'ru', 'uz')),
  constraint site_visits_device check (device in ('phone', 'tablet', 'computer')),
  constraint site_visits_country check (country is null or country ~ '^[A-Z]{2}$'),
  constraint site_visits_city check (city is null or char_length(city) between 1 and 80)
);

create index if not exists site_visits_day_idx on public.site_visits (account_id, day);
create index if not exists site_visits_at_idx on public.site_visits (account_id, at desc);
create index if not exists site_visits_visitor_idx on public.site_visits (visitor, at);

alter table public.site_visits enable row level security;

drop policy if exists "site_visits: members read their account" on public.site_visits;
create policy "site_visits: members read their account"
  on public.site_visits for select
  to authenticated
  using (account_id in (select public.my_account_ids()));

revoke all on public.site_visits from public, anon, authenticated;
grant select on public.site_visits to authenticated;
grant all on public.site_visits to service_role;

-- ---------------------------------------------------------------------------
-- Write: the site's route only
-- ---------------------------------------------------------------------------

-- One visit. True when it was counted.
--
-- Quietly drops what is not a person: more than 400 things from one visitor in
-- a day. The same page again within 10 seconds (a reload, a double tap on
-- back) is one look. Rows older than 400 days go, a few at a time.
create or replace function public.count_visit(
  p_visitor text,
  p_kind    text,
  p_path    text,
  p_detail  text,
  p_source  text,
  p_locale  text,
  p_device  text,
  p_country text,
  p_city    text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_day     date := (now() at time zone 'Asia/Tashkent')::date;
begin
  -- One photographer's site today: the first active account, as the site's
  -- reviews and profile pictures do.
  select a.id into v_account from public.accounts a where a.status = 'active' order by a.created_at limit 1;
  if v_account is null then return false; end if;

  if (select count(*) from (
        select 1 from public.site_visits v
         where v.visitor = p_visitor and v.at > now() - interval '1 day' limit 400) x) >= 400 then
    return false;
  end if;
  if exists (
    select 1 from public.site_visits v
     where v.visitor = p_visitor and v.at > now() - interval '10 seconds'
       and v.kind = p_kind and v.path = p_path and v.detail is not distinct from p_detail
  ) then
    return false;
  end if;

  insert into public.site_visits (account_id, day, visitor, kind, path, detail, source, locale, device, country, city)
  values (v_account, v_day, p_visitor, p_kind, p_path, p_detail, p_source, p_locale, p_device, p_country, p_city);

  if random() < 0.01 then
    delete from public.site_visits v
     where v.id in (select o.id from public.site_visits o where o.at < now() - interval '400 days' order by o.at limit 500);
  end if;
  return true;
end;
$$;

revoke all on function public.count_visit(text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.count_visit(text, text, text, text, text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Read: the Studio
-- ---------------------------------------------------------------------------

-- Everything the Visitors page shows for the last p_days days (today
-- included), and the same many days before them to compare with.
--
-- A visitor is counted once a day. Where they came from is the first outside
-- site of that day; what they did later the same day goes to it too, which is
-- what makes "Instagram brought 2 bookings" possible.
create or replace function public.studio_visits(p_account uuid, p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_from  date;
  v_out   jsonb;
begin
  perform public.studio_service_guard(p_account, null);
  v_from := v_today - (v_days - 1);

  with span as materialized (
    select v.* from public.site_visits v
     where v.account_id = p_account and v.day between v_from and v_today
  ),
  before as materialized (
    select v.* from public.site_visits v
     where v.account_id = p_account and v.day between v_from - v_days and v_from - 1
  ),
  people as materialized (
    select s.day, s.visitor,
           coalesce((array_agg(s.source order by s.at) filter (where s.source is not null))[1], 'direct') as source,
           (array_agg(s.device order by s.at))[1] as device,
           (array_agg(s.locale order by s.at desc))[1] as locale,
           (array_agg(s.country order by s.at) filter (where s.country is not null))[1] as country,
           (array_agg(s.city order by s.at) filter (where s.city is not null))[1] as city,
           count(*) filter (where s.kind = 'view') as views,
           bool_or(s.kind = 'view' and s.path like '/services/%') as saw_service,
           bool_or((s.kind = 'view' and s.path = '/book') or s.kind in ('day', 'booked')) as opened,
           bool_or(s.kind in ('day', 'booked')) as picked,
           bool_or(s.kind = 'booked') as booked
      from span s
     group by s.day, s.visitor
  )
  select jsonb_build_object(
    'from', v_from,
    'to', v_today,
    'since', (select min(v.day) from public.site_visits v where v.account_id = p_account),
    'now', (select count(distinct v.visitor) from public.site_visits v
             where v.account_id = p_account and v.at > now() - interval '5 minutes'),
    'totals', (select jsonb_build_object(
        'visitors', count(*),
        'views', coalesce(sum(p.views), 0),
        'onePage', count(*) filter (where p.views <= 1),
        'services', count(*) filter (where p.saw_service),
        'opened', count(*) filter (where p.opened),
        'picked', count(*) filter (where p.picked),
        'booked', count(*) filter (where p.booked)) from people p),
    'before', (select jsonb_build_object(
        'visitors', count(distinct (b.day, b.visitor)),
        'views', count(*) filter (where b.kind = 'view'),
        'opened', count(distinct (b.day, b.visitor)) filter (where (b.kind = 'view' and b.path = '/book') or b.kind in ('day', 'booked')),
        'booked', count(distinct (b.day, b.visitor)) filter (where b.kind = 'booked')) from before b),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'visitors', d.visitors, 'views', d.views) order by d.day), '[]')
               from (select p.day, count(*) as visitors, sum(p.views) as views from people p group by p.day) d),
    'sources', (select coalesce(jsonb_agg(x.j order by x.n desc, x.k), '[]') from (
        select p.source as k, count(*) as n,
               jsonb_build_object('key', p.source, 'visitors', count(*),
                                  'opened', count(*) filter (where p.opened), 'booked', count(*) filter (where p.booked)) as j
          from people p group by p.source order by n desc, k limit 12) x),
    'pages', (select coalesce(jsonb_agg(x.j order by x.n desc, x.v desc, x.k), '[]') from (
        select s.path as k, count(distinct (s.day, s.visitor)) as n, count(*) as v,
               jsonb_build_object('key', s.path, 'visitors', count(distinct (s.day, s.visitor)), 'views', count(*)) as j
          from span s where s.kind = 'view' group by s.path order by n desc, v desc, k limit 15) x),
    'actions', (select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'detail', a.detail, 'count', a.n) order by a.n desc, a.kind, a.detail), '[]')
                  from (select s.kind, s.detail, count(*) as n from span s where s.kind not in ('view', 'day', 'booked') group by s.kind, s.detail) a),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('key', x.k, 'visitors', x.n) order by x.n desc, x.k), '[]')
                  from (select p.device as k, count(*) as n from people p group by p.device) x),
    'locales', (select coalesce(jsonb_agg(jsonb_build_object('key', x.k, 'visitors', x.n) order by x.n desc, x.k), '[]')
                  from (select p.locale as k, count(*) as n from people p group by p.locale) x),
    'places', (select coalesce(jsonb_agg(jsonb_build_object('country', x.country, 'city', x.city, 'visitors', x.n) order by x.n desc, x.country, x.city), '[]')
                 from (select p.country, p.city, count(*) as n from people p where p.country is not null
                        group by p.country, p.city order by n desc, p.country, p.city limit 10) x)
  ) into v_out;
  return v_out;
end;
$$;

revoke all on function public.studio_visits(uuid, integer) from public, anon;
grant execute on function public.studio_visits(uuid, integer) to authenticated;

notify pgrst, 'reload schema';

commit;

-- ---------------------------------------------------------------------------
-- What is there (the SQL editor shows these):
--
--   select day, count(distinct visitor) as visitors, count(*) filter (where kind = 'view') as views
--     from public.site_visits group by day order by day desc;
--
-- To undo (everything counted so far is deleted with it):
--
--   begin;
--   drop function if exists public.studio_visits(uuid, integer);
--   drop function if exists public.count_visit(text, text, text, text, text, text, text, text, text);
--   drop table if exists public.site_visits;
--   delete from supabase_migrations.schema_migrations where version = '20270102120000';
--   notify pgrst, 'reload schema';
--   commit;
-- ---------------------------------------------------------------------------
