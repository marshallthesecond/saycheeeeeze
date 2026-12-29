-- Accounts for the site's visitors: Google and Telegram sign-in.
-- Marshall, 2026-12-29.
--
--   visitors          one row per person who signed in on the site. The login
--                     itself is Supabase Auth's (auth.users); this holds what
--                     the site needs to know about them. Not the Studio's
--                     accounts: those are accounts and account_members, and a
--                     visitor has neither.
--   gallery_members   the private galleries a person has saved to their
--                     account. A gallery is saved by opening it with its code
--                     while signed in, or by signing in while it is open.
--                     Codes work without an account, as before.
--   bookings.visitor_id   whose account a booking is on, if anyone's.
--   comments.visitor_id   who wrote a comment. Since this version a comment
--                     needs an account; the ones written before it have none
--                     and stay as they are.
--
-- Visitors never reach these tables themselves. Sign-ups being open means
-- anybody can hold a valid login, so nothing here is granted to the
-- `authenticated` role except the two studio_* functions, which check the
-- account membership first. The site's server calls the rest with the service
-- key, after checking whose session it is.
--
-- Everything is ADDED: the site that is live before the new code is deployed
-- keeps working, comments without an account included. post_comment() and
-- album_comments() are left for it and can go in a later clean-up.
--
-- RUN THE WHOLE FILE AT ONCE, including begin/commit, AFTER
-- 20261228120000_reviews_and_comments.sql. It is re-runnable. Then record it:
--
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261229120000', 'visitor_accounts');

begin;

do $$
begin
  if to_regprocedure('public.feedback_limit(text, integer, integer)') is null then
    raise exception 'Run 20261228120000_reviews_and_comments.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.visitors (
  -- The same id as the login. Deleting the login deletes this and, with it,
  -- the person's saved galleries and comments; their bookings stay, unlinked.
  id                uuid primary key references auth.users(id) on delete cascade,
  -- Shown beside their comments. From Google or Telegram at first, theirs to change.
  name              text not null,
  locale            text not null default 'ru',
  -- Telegram's own number for them, when Telegram is one of their sign-in
  -- methods: the bot can write to it, and bookings already linked to it are theirs.
  telegram_id       bigint,
  telegram_username text,
  created_at        timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  constraint visitors_name check (char_length(name) between 1 and 40),
  constraint visitors_locale check (locale in ('en', 'ru', 'uz'))
);

create index if not exists visitors_telegram_idx on public.visitors (telegram_id) where telegram_id is not null;

create table if not exists public.gallery_members (
  gallery_id     uuid not null references public.galleries(id) on delete cascade,
  visitor_id     uuid not null references public.visitors(id) on delete cascade,
  created_at     timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  primary key (gallery_id, visitor_id)
);

create index if not exists gallery_members_visitor_idx on public.gallery_members (visitor_id, created_at desc);

alter table public.bookings
  add column if not exists visitor_id uuid references public.visitors(id) on delete set null;
create index if not exists bookings_visitor_idx on public.bookings (visitor_id) where visitor_id is not null;

alter table public.comments
  add column if not exists visitor_id uuid references public.visitors(id) on delete cascade;
create index if not exists comments_visitor_idx on public.comments (visitor_id, created_at desc) where visitor_id is not null;

-- A comment from an account carries neither: the account says who wrote it.
alter table public.comments alter column ip_hash drop not null;
alter table public.comments alter column owner_hash drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'comments_author_known') then
    alter table public.comments
      add constraint comments_author_known
      check (visitor_id is not null or (ip_hash is not null and owner_hash is not null));
  end if;
end $$;

alter table public.visitors enable row level security;
alter table public.gallery_members enable row level security;

-- No policies: with row level security on, that is "nobody" for the public
-- roles. Explicit revokes too, so it holds under either Supabase default.
revoke all on public.visitors from public, anon, authenticated;
revoke all on public.gallery_members from public, anon, authenticated;
grant all on public.visitors to service_role;
grant all on public.gallery_members to service_role;

-- ---------------------------------------------------------------------------
-- Signing in
-- ---------------------------------------------------------------------------

-- Called once after every sign-in and whenever a sign-in method is connected
-- or disconnected. Makes the person's row the first time (with p_name), and
-- keeps their Telegram number as it is now: null when Telegram is not one of
-- their methods. Bookings already linked to that Telegram chat become theirs.
create or replace function public.visitor_sign_in(
  p_user              uuid,
  p_name              text,
  p_locale            text,
  p_telegram_id       bigint,
  p_telegram_username text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name   text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
  v_locale text := case when p_locale in ('en', 'ru', 'uz') then p_locale else 'ru' end;
  v_row    public.visitors%rowtype;
  v_new    boolean;
begin
  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception using errcode = 'P0001', message = 'visitor:not_found';
  end if;
  if v_name = '' then
    v_name := case v_locale when 'en' then 'Guest' when 'uz' then 'Mehmon' else 'Гость' end;
  end if;

  v_new := not exists (select 1 from public.visitors v where v.id = p_user);

  insert into public.visitors (id, name, locale, telegram_id, telegram_username)
  values (p_user, btrim(v_name), v_locale, p_telegram_id, nullif(btrim(coalesce(p_telegram_username, '')), ''))
  on conflict (id) do update
     set locale            = excluded.locale,
         telegram_id       = excluded.telegram_id,
         telegram_username = excluded.telegram_username,
         last_seen_at      = now()
  returning * into v_row;

  if v_row.telegram_id is not null then
    update public.bookings b
       set visitor_id = v_row.id
     where b.telegram_chat_id = v_row.telegram_id and b.visitor_id is null;
  end if;

  return jsonb_build_object('name', v_row.name, 'created', v_new);
end;
$$;

revoke all on function public.visitor_sign_in(uuid, text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.visitor_sign_in(uuid, text, text, bigint, text) to service_role;

-- Their name, on their comments too. visitor:name when it will not do.
create or replace function public.visitor_set_name(p_visitor uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if char_length(v_name) not between 1 and 40 or v_name ~* '(https?://|www\.|t\.me/)' then
    raise exception using errcode = 'P0001', message = 'visitor:name';
  end if;
  update public.visitors v set name = v_name where v.id = p_visitor;
  if not found then
    raise exception using errcode = 'P0001', message = 'visitor:not_found';
  end if;
  update public.comments c set author_name = v_name where c.visitor_id = p_visitor;
  return v_name;
end;
$$;

revoke all on function public.visitor_set_name(uuid, text) from public, anon, authenticated;
grant execute on function public.visitor_set_name(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Private galleries
-- ---------------------------------------------------------------------------

-- Saves galleries to an account. The caller has already checked that this
-- browser holds each one's code (its signed cookie, or the code just typed).
-- Only private client galleries that are open now. Returns the slugs saved.
create or replace function public.visitor_save_galleries(p_visitor uuid, p_slugs text[])
returns setof text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.visitors v where v.id = p_visitor) then
    raise exception using errcode = 'P0001', message = 'visitor:not_found';
  end if;

  return query
  with wanted as (
    select g.id, g.slug
      from public.galleries g
     where g.kind = 'client'
       and g.visibility = 'private'
       and g.is_published
       and (g.expires_at is null or g.expires_at > now())
       and lower(g.slug) in (select lower(s) from unnest(coalesce(p_slugs, '{}'::text[])) as s)
     limit 100
  ),
  saved as (
    insert into public.gallery_members (gallery_id, visitor_id)
    select w.id, p_visitor from wanted w
    on conflict (gallery_id, visitor_id) do update set last_opened_at = now()
    returning gallery_id
  )
  select w.slug from wanted w join saved s on s.gallery_id = w.id;
end;
$$;

revoke all on function public.visitor_save_galleries(uuid, text[]) from public, anon, authenticated;
grant execute on function public.visitor_save_galleries(uuid, text[]) to service_role;

-- Is this gallery on this account? Notes when it was last opened, at most
-- once in ten minutes.
create or replace function public.visitor_open_gallery(p_visitor uuid, p_gallery uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.gallery_members m where m.gallery_id = p_gallery and m.visitor_id = p_visitor
  ) then
    return false;
  end if;
  update public.gallery_members m
     set last_opened_at = now()
   where m.gallery_id = p_gallery and m.visitor_id = p_visitor
     and m.last_opened_at < now() - interval '10 minutes';
  return true;
end;
$$;

revoke all on function public.visitor_open_gallery(uuid, uuid) from public, anon, authenticated;
grant execute on function public.visitor_open_gallery(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------

-- Puts bookings on an account: the ones this browser has just made (the
-- caller checked its signed cookie). Only bookings nobody has, no older than
-- two days. Returns the references that were added now.
create or replace function public.visitor_claim_bookings(p_visitor uuid, p_refs text[])
returns setof text
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.bookings b
     set visitor_id = p_visitor
   where b.ref = any (coalesce(p_refs, '{}'::text[]))
     and b.visitor_id is null
     and b.created_at > now() - interval '2 days'
     and exists (select 1 from public.visitors v where v.id = p_visitor)
  returning b.ref;
$$;

revoke all on function public.visitor_claim_bookings(uuid, text[]) from public, anon, authenticated;
grant execute on function public.visitor_claim_bookings(uuid, text[]) to service_role;

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------

-- A new comment from an account, on a published album, about p_photo or (null)
-- the album. Under the account's name.
--
-- Refusals (feedback:<reason>): signed_out, not_found, body, links, invalid,
-- photo_not_found, duplicate, rate_limited.
create or replace function public.post_visitor_comment(
  p_visitor uuid,
  p_slug    text,
  p_photo   uuid,
  p_body    text,
  p_locale  text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_gallery uuid;
  v_account uuid;
  v_name    text;
  v_body    text := btrim(coalesce(p_body, ''));
  v_row     public.comments%rowtype;
begin
  select v.name into v_name from public.visitors v where v.id = p_visitor;
  if v_name is null then
    raise exception using errcode = 'P0001', message = 'feedback:signed_out';
  end if;

  select g.id, g.account_id into v_gallery, v_account
    from public.galleries g
   where g.kind = 'album' and g.is_published and lower(g.slug) = lower(coalesce(p_slug, ''))
   limit 1;
  if v_gallery is null then
    raise exception using errcode = 'P0001', message = 'feedback:not_found';
  end if;

  if char_length(v_body) not between 2 and 800 then
    raise exception using errcode = 'P0001', message = 'feedback:body';
  end if;
  if v_body ~* '(https?://|www\.|t\.me/)' then
    raise exception using errcode = 'P0001', message = 'feedback:links';
  end if;
  if coalesce(p_locale, '') not in ('en', 'ru', 'uz') then
    raise exception using errcode = 'P0001', message = 'feedback:invalid';
  end if;

  if p_photo is not null and not exists (
    select 1 from public.photos p
     where p.id = p_photo and p.gallery_id = v_gallery and p.status = 'ready' and not p.hidden
  ) then
    raise exception using errcode = 'P0001', message = 'feedback:photo_not_found';
  end if;

  if exists (
    select 1 from public.comments c
     where c.visitor_id = p_visitor and c.body = v_body and c.gallery_id = v_gallery
       and c.photo_id is not distinct from p_photo and c.created_at > now() - interval '1 hour'
  ) then
    raise exception using errcode = 'P0001', message = 'feedback:duplicate';
  end if;

  -- Per person now, not per address: a mobile carrier puts many people behind
  -- one address. The album's own ceiling stays.
  perform public.feedback_limit('visitor:' || p_visitor, 10, 60);
  perform public.feedback_limit('album:' || v_gallery, 60, 300);

  insert into public.comments (account_id, gallery_id, photo_id, visitor_id, author_name, body, locale)
  values (v_account, v_gallery, p_photo, p_visitor, v_name, v_body, p_locale)
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'photo_id', v_row.photo_id,
    'author_name', v_row.author_name,
    'body', v_row.body,
    'reply', v_row.reply,
    'replied_at', v_row.replied_at,
    'created_at', v_row.created_at,
    'mine', true
  );
end;
$$;

revoke all on function public.post_visitor_comment(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.post_visitor_comment(uuid, text, uuid, text, text) to service_role;

-- What an album page shows, and which of them p_visitor wrote (null: nobody
-- is signed in). The same list as album_comments(). Never the account's id.
create or replace function public.album_comments_for(p_slug text, p_visitor uuid)
returns table (
  id          uuid,
  photo_id    uuid,
  author_name text,
  body        text,
  reply       text,
  replied_at  timestamptz,
  created_at  timestamptz,
  mine        boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.id, a.photo_id, a.author_name, a.body, a.reply, a.replied_at, a.created_at,
         coalesce(c.visitor_id = p_visitor, false)
    from public.album_comments(p_slug) a
    join public.comments c on c.id = a.id
   order by a.created_at desc;
$$;

revoke all on function public.album_comments_for(text, uuid) from public, anon, authenticated;
grant execute on function public.album_comments_for(text, uuid) to service_role;

-- The writer deleting their own comment, from any device they are signed in on.
create or replace function public.delete_visitor_comment(p_visitor uuid, p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.comments c where c.id = p_id and c.visitor_id = p_visitor;
  return found;
end;
$$;

revoke all on function public.delete_visitor_comment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_visitor_comment(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- The Studio: who has a gallery on their account
-- ---------------------------------------------------------------------------

create or replace function public.studio_gallery_people(p_account uuid, p_gallery uuid)
returns table (
  visitor_id        uuid,
  name              text,
  telegram_username text,
  saved_at          timestamptz,
  last_opened_at    timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.studio_service_guard(p_account, null);
  return query
    select v.id, v.name, v.telegram_username, m.created_at, m.last_opened_at
      from public.gallery_members m
      join public.galleries g on g.id = m.gallery_id
      join public.visitors v on v.id = m.visitor_id
     where g.id = p_gallery and g.account_id = p_account
     order by m.created_at
     limit 500;
end;
$$;

revoke all on function public.studio_gallery_people(uuid, uuid) from public, anon;
grant execute on function public.studio_gallery_people(uuid, uuid) to authenticated;

-- Takes a gallery off one person's account: it closes for them at once. The
-- code still opens it for whoever knows it, them included.
-- Refusals: studio:not_found.
create or replace function public.studio_remove_person(p_account uuid, p_gallery uuid, p_visitor uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.studio_service_guard(p_account, null);
  delete from public.gallery_members m
   using public.galleries g
   where g.id = m.gallery_id and g.account_id = p_account
     and m.gallery_id = p_gallery and m.visitor_id = p_visitor;
  if not found then
    raise exception using errcode = 'P0001', message = 'studio:not_found';
  end if;
end;
$$;

revoke all on function public.studio_remove_person(uuid, uuid, uuid) from public, anon;
grant execute on function public.studio_remove_person(uuid, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

-- ---------------------------------------------------------------------------
-- What is there (the SQL editor shows these):
--
--   select v.name, v.telegram_username, v.created_at, v.last_seen_at,
--          (select count(*) from public.gallery_members m where m.visitor_id = v.id) as galleries,
--          (select count(*) from public.bookings b where b.visitor_id = v.id) as bookings,
--          (select count(*) from public.comments c where c.visitor_id = v.id) as comments
--     from public.visitors v order by v.created_at desc;
--
-- To undo (accounts' saved galleries, and comments written from accounts, are
-- deleted; the logins themselves stay in Authentication, Users). Put the code
-- from before this version back first.
--
--   begin;
--   drop function if exists public.studio_remove_person(uuid, uuid, uuid);
--   drop function if exists public.studio_gallery_people(uuid, uuid);
--   drop function if exists public.delete_visitor_comment(uuid, uuid);
--   drop function if exists public.album_comments_for(text, uuid);
--   drop function if exists public.post_visitor_comment(uuid, text, uuid, text, text);
--   drop function if exists public.visitor_claim_bookings(uuid, text[]);
--   drop function if exists public.visitor_open_gallery(uuid, uuid);
--   drop function if exists public.visitor_save_galleries(uuid, text[]);
--   drop function if exists public.visitor_set_name(uuid, text);
--   drop function if exists public.visitor_sign_in(uuid, text, text, bigint, text);
--   delete from public.comments where visitor_id is not null;
--   alter table public.comments drop constraint if exists comments_author_known;
--   alter table public.comments drop column if exists visitor_id;
--   alter table public.comments alter column ip_hash set not null;
--   alter table public.comments alter column owner_hash set not null;
--   alter table public.bookings drop column if exists visitor_id;
--   drop table if exists public.gallery_members;
--   drop table if exists public.visitors;
--   delete from supabase_migrations.schema_migrations where version = '20261229120000';
--   notify pgrst, 'reload schema';
--   commit;
-- ---------------------------------------------------------------------------
