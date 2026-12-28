-- Reviews from clients and comments on portfolio albums. Marshall, 2026-12-28.
--
--   reviews           one per private client gallery, written by whoever holds
--                     its passkey: stars, words, a name, optionally one photo
--                     from that gallery, and whether it may be shown on the
--                     site. Shown on the About page and on Home at once; the
--                     photographer can hide one, pin it to Home and reply.
--   comments          on a portfolio album, about one photo or the whole
--                     album, by anyone with a name. Shown at once; the
--                     photographer can hide one, reply, or delete it, and the
--                     person who wrote it can delete it from the same browser.
--   feedback_writes   one row per accepted write, for the limits below.
--
-- Nobody writes these tables directly. Visitors go through the site's API
-- routes, which check the passkey cookie, the honeypot, the form token and
-- links, then call the functions below with the service key; those functions
-- are not open to the public API roles, so the checks cannot be skipped by
-- calling PostgREST with the public key. The Studio goes through studio_*
-- functions, which check the signed-in member's account.
--
-- Refusals are raised as feedback:<reason> (visitors) and studio:<reason>
-- (the Studio), and the routes turn them into messages.
--
-- RUN THE WHOLE FILE AT ONCE, including begin/commit, AFTER
-- 20261221120000_profile_photos.sql. It is re-runnable. Then record it:
--
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261228120000', 'reviews_and_comments');

begin;

do $$
begin
  if to_regprocedure('public.studio_service_guard(uuid, text)') is null then
    raise exception 'Run 20261120120000_service_content.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.reviews (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  -- Null once the gallery is deleted: the review stays, its words were given.
  gallery_id    uuid references public.galleries(id) on delete set null,
  -- What the gallery was called when the review was written, for the Studio.
  gallery_title text not null default '',
  rating        smallint not null,
  body          text not null,
  author_name   text not null,
  photo_id      uuid references public.photos(id) on delete set null,
  -- The client's choice. false: only the photographer sees it.
  shown         boolean not null default true,
  -- The photographer's choices.
  hidden        boolean not null default false,
  pinned        boolean not null default false,
  reply         text,
  replied_at    timestamptz,
  locale        text not null default 'ru',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- One per gallery. NULLs are distinct, so reviews of deleted galleries stay.
  constraint reviews_gallery_key unique (gallery_id),
  constraint reviews_rating check (rating between 1 and 5),
  constraint reviews_body check (char_length(body) between 1 and 1000),
  constraint reviews_name check (char_length(author_name) between 1 and 60),
  constraint reviews_reply check (reply is null or char_length(reply) between 1 and 1000),
  constraint reviews_locale check (locale in ('en', 'ru', 'uz'))
);

create index if not exists reviews_account_idx on public.reviews (account_id, created_at desc);
create index if not exists reviews_photo_idx on public.reviews (photo_id);

create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  gallery_id  uuid not null references public.galleries(id) on delete cascade,
  -- Null: about the whole album. A comment about a photo goes with the photo.
  photo_id    uuid references public.photos(id) on delete cascade,
  author_name text not null,
  body        text not null,
  hidden      boolean not null default false,
  reply       text,
  replied_at  timestamptz,
  locale      text not null default 'ru',
  -- sha256 of the visitor's address with the site's salt: the limits, never shown.
  ip_hash     text not null,
  -- sha256 of a random token the writer's browser keeps, so they can delete it.
  owner_hash  text not null,
  created_at  timestamptz not null default now(),
  constraint comments_name check (char_length(author_name) between 1 and 40),
  constraint comments_body check (char_length(body) between 2 and 800),
  constraint comments_reply check (reply is null or char_length(reply) between 1 and 1000),
  constraint comments_locale check (locale in ('en', 'ru', 'uz'))
);

create index if not exists comments_gallery_idx on public.comments (gallery_id, created_at desc);
create index if not exists comments_account_idx on public.comments (account_id, created_at desc);
create index if not exists comments_photo_idx on public.comments (photo_id);
create index if not exists comments_ip_idx on public.comments (ip_hash, created_at);

create table if not exists public.feedback_writes (
  key        text not null,
  created_at timestamptz not null default now()
);

create index if not exists feedback_writes_key_idx on public.feedback_writes (key, created_at);

alter table public.reviews enable row level security;
alter table public.comments enable row level security;
alter table public.feedback_writes enable row level security;

-- Members read their own (the Studio reads through the functions below, this
-- is for the SQL editor and later tools). Visitors read nothing directly.
drop policy if exists "reviews: members read their account" on public.reviews;
create policy "reviews: members read their account"
  on public.reviews for select
  to authenticated
  using (account_id in (select public.my_account_ids()));

drop policy if exists "comments: members read their account" on public.comments;
create policy "comments: members read their account"
  on public.comments for select
  to authenticated
  using (account_id in (select public.my_account_ids()));

-- Explicit, so it is the same under the old and the new Supabase default for
-- new tables. service_role for the site's routes, the Telegram buttons and the
-- worker's daily database copy.
revoke all on public.reviews from public, anon, authenticated;
revoke all on public.comments from public, anon, authenticated;
revoke all on public.feedback_writes from public, anon, authenticated;
grant select on public.reviews to authenticated;
grant select on public.comments to authenticated;
grant all on public.reviews to service_role;
grant all on public.comments to service_role;
grant all on public.feedback_writes to service_role;

-- ---------------------------------------------------------------------------
-- Limits
-- ---------------------------------------------------------------------------

-- At most p_short writes in ten minutes and p_day in a day under one key, or
-- feedback:rate_limited. Counts only writes that went through: the caller
-- raises after this on anything else, and the raise rolls this row back too.
create or replace function public.feedback_limit(p_key text, p_short integer, p_day integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.feedback_writes
   where key = p_key and created_at < now() - interval '2 days';

  if (select count(*) from public.feedback_writes
       where key = p_key and created_at > now() - interval '10 minutes') >= p_short
     or (select count(*) from public.feedback_writes
          where key = p_key and created_at > now() - interval '1 day') >= p_day then
    raise exception using errcode = 'P0001', message = 'feedback:rate_limited';
  end if;

  insert into public.feedback_writes (key) values (p_key);
end;
$$;

revoke all on function public.feedback_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.feedback_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Comments: the site
-- ---------------------------------------------------------------------------

-- A new comment on a published album, about p_photo or (null) the album.
-- Returns the comment as the page shows it.
--
-- Refusals (feedback:<reason>): not_found, name, body, links, invalid,
-- photo_not_found, duplicate, rate_limited.
create or replace function public.post_comment(
  p_slug       text,
  p_photo      uuid,
  p_name       text,
  p_body       text,
  p_locale     text,
  p_ip_hash    text,
  p_owner_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_gallery uuid;
  v_account uuid;
  v_name    text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_body    text := btrim(coalesce(p_body, ''));
  v_row     public.comments%rowtype;
begin
  select g.id, g.account_id into v_gallery, v_account
    from public.galleries g
   where g.kind = 'album' and g.is_published and lower(g.slug) = lower(coalesce(p_slug, ''))
   limit 1;
  if v_gallery is null then
    raise exception using errcode = 'P0001', message = 'feedback:not_found';
  end if;

  if char_length(v_name) not between 1 and 40 then
    raise exception using errcode = 'P0001', message = 'feedback:name';
  end if;
  if char_length(v_body) not between 2 and 800 then
    raise exception using errcode = 'P0001', message = 'feedback:body';
  end if;
  if v_body ~* '(https?://|www\.|t\.me/)' or v_name ~* '(https?://|www\.|t\.me/)' then
    raise exception using errcode = 'P0001', message = 'feedback:links';
  end if;
  if coalesce(p_locale, '') not in ('en', 'ru', 'uz')
     or coalesce(p_ip_hash, '') !~ '^[0-9a-f]{64}$'
     or coalesce(p_owner_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0001', message = 'feedback:invalid';
  end if;

  if p_photo is not null and not exists (
    select 1 from public.photos p
     where p.id = p_photo and p.gallery_id = v_gallery and p.status = 'ready' and not p.hidden
  ) then
    raise exception using errcode = 'P0001', message = 'feedback:photo_not_found';
  end if;

  -- The same words from the same address within the hour: a double tap or a
  -- script. Once is enough.
  if exists (
    select 1 from public.comments c
     where c.ip_hash = p_ip_hash and c.body = v_body and c.created_at > now() - interval '1 hour'
  ) then
    raise exception using errcode = 'P0001', message = 'feedback:duplicate';
  end if;

  -- Five in ten minutes and thirty a day from one address (a mobile carrier
  -- puts many people behind one, so not fewer); three hundred a day on one
  -- album, whoever writes them.
  perform public.feedback_limit('ip:' || p_ip_hash, 5, 30);
  perform public.feedback_limit('album:' || v_gallery, 60, 300);

  insert into public.comments (account_id, gallery_id, photo_id, author_name, body, locale, ip_hash, owner_hash)
  values (v_account, v_gallery, p_photo, v_name, v_body, p_locale, p_ip_hash, p_owner_hash)
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'photo_id', v_row.photo_id,
    'author_name', v_row.author_name,
    'body', v_row.body,
    'reply', v_row.reply,
    'replied_at', v_row.replied_at,
    'created_at', v_row.created_at
  );
end;
$$;

revoke all on function public.post_comment(text, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.post_comment(text, uuid, text, text, text, text, text) to service_role;

-- What an album page shows: its comments that are not hidden, newest first.
-- A comment about a photo that has left the album (moved, hidden) drops out.
create or replace function public.album_comments(p_slug text)
returns table (
  id          uuid,
  photo_id    uuid,
  author_name text,
  body        text,
  reply       text,
  replied_at  timestamptz,
  created_at  timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.photo_id, c.author_name, c.body, c.reply, c.replied_at, c.created_at
    from public.comments c
    join public.galleries g on g.id = c.gallery_id
   where g.kind = 'album'
     and g.is_published
     and lower(g.slug) = lower(coalesce(p_slug, ''))
     and not c.hidden
     and (c.photo_id is null or exists (
       select 1 from public.photos p
        where p.id = c.photo_id and p.gallery_id = c.gallery_id and p.status = 'ready' and not p.hidden
     ))
   order by c.created_at desc
   limit 500;
$$;

revoke all on function public.album_comments(text) from public;
grant execute on function public.album_comments(text) to anon, authenticated, service_role;

-- The writer deleting their own comment: the hash of the token their browser
-- kept has to match. True when one was deleted.
create or replace function public.delete_own_comment(p_id uuid, p_owner_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(p_owner_hash, '') !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  delete from public.comments c where c.id = p_id and c.owner_hash = p_owner_hash;
  return found;
end;
$$;

revoke all on function public.delete_own_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_own_comment(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Reviews: the client's gallery
-- ---------------------------------------------------------------------------

-- Writes the review of one private client gallery, or rewrites it. The route
-- has checked the passkey cookie; this checks the gallery is one a review can
-- be left on (a published private client gallery that has not expired) and
-- that the photo is from it.
--
-- Refusals (feedback:<reason>): not_found, rating, name, body, invalid,
-- photo_not_found, rate_limited.
create or replace function public.save_client_review(
  p_gallery uuid,
  p_rating  integer,
  p_body    text,
  p_name    text,
  p_photo   uuid,
  p_shown   boolean,
  p_locale  text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_title   text;
  v_name    text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_body    text := btrim(coalesce(p_body, ''));
  v_row     public.reviews%rowtype;
  v_new     boolean;
begin
  select g.account_id, g.title into v_account, v_title
    from public.galleries g
   where g.id = p_gallery
     and g.kind = 'client'
     and g.is_published
     and g.visibility = 'private'
     and (g.expires_at is null or g.expires_at > now());
  if v_account is null then
    raise exception using errcode = 'P0001', message = 'feedback:not_found';
  end if;

  if p_rating is null or p_rating not between 1 and 5 then
    raise exception using errcode = 'P0001', message = 'feedback:rating';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception using errcode = 'P0001', message = 'feedback:name';
  end if;
  if char_length(v_body) not between 1 and 1000 then
    raise exception using errcode = 'P0001', message = 'feedback:body';
  end if;
  if p_shown is null or coalesce(p_locale, '') not in ('en', 'ru', 'uz') then
    raise exception using errcode = 'P0001', message = 'feedback:invalid';
  end if;

  if p_photo is not null and not exists (
    select 1 from public.photos p
     where p.id = p_photo and p.gallery_id = p_gallery and p.status = 'ready' and not p.hidden
  ) then
    raise exception using errcode = 'P0001', message = 'feedback:photo_not_found';
  end if;

  -- Ten saves in ten minutes, thirty a day, per gallery.
  perform public.feedback_limit('review:' || p_gallery, 10, 30);

  v_new := not exists (select 1 from public.reviews r where r.gallery_id = p_gallery);

  insert into public.reviews (account_id, gallery_id, gallery_title, rating, body, author_name, photo_id, shown, locale)
  values (v_account, p_gallery, coalesce(v_title, ''), p_rating, v_body, v_name, p_photo, p_shown, p_locale)
  on conflict (gallery_id) do update
     set rating        = excluded.rating,
         body          = excluded.body,
         author_name   = excluded.author_name,
         photo_id      = excluded.photo_id,
         shown         = excluded.shown,
         locale        = excluded.locale,
         gallery_title = excluded.gallery_title,
         updated_at    = now()
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'created', v_new,
    'rating', v_row.rating,
    'body', v_row.body,
    'author_name', v_row.author_name,
    'photo_id', v_row.photo_id,
    'shown', v_row.shown,
    'hidden', v_row.hidden,
    'reply', v_row.reply,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function public.save_client_review(uuid, integer, text, text, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.save_client_review(uuid, integer, text, text, uuid, boolean, text) to service_role;

-- The review of one gallery, for its own page, or null.
create or replace function public.client_review(p_gallery uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
           'id', r.id,
           'rating', r.rating,
           'body', r.body,
           'author_name', r.author_name,
           'photo_id', r.photo_id,
           'shown', r.shown,
           'reply', r.reply,
           'created_at', r.created_at,
           'updated_at', r.updated_at
         )
    from public.reviews r
   where r.gallery_id = p_gallery;
$$;

revoke all on function public.client_review(uuid) from public, anon, authenticated;
grant execute on function public.client_review(uuid) to service_role;

-- The client taking their review back. True when there was one.
create or replace function public.delete_client_review(p_gallery uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.reviews r where r.gallery_id = p_gallery and p_gallery is not null;
  return found;
end;
$$;

revoke all on function public.delete_client_review(uuid) from public, anon, authenticated;
grant execute on function public.delete_client_review(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Reviews: the site
-- ---------------------------------------------------------------------------

-- Every review the client allowed on the site and the photographer has not
-- hidden: pinned first, then newest. The photo, when there is one and it is
-- still in that review's gallery, with the columns the site builds a photo
-- from (as profile_pictures() does). Never the gallery or its title.
create or replace function public.site_reviews()
returns table (
  id          uuid,
  account_id  uuid,
  rating      integer,
  body        text,
  author_name text,
  reply       text,
  replied_at  timestamptz,
  pinned      boolean,
  locale      text,
  created_at  timestamptz,
  photo       jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.id,
         r.account_id,
         r.rating::integer,
         r.body,
         r.author_name,
         r.reply,
         r.replied_at,
         r.pinned,
         r.locale,
         r.created_at,
         case when p.id is null then null else jsonb_build_object(
           'id', p.id,
           'gallery_id', p.gallery_id,
           'storage_path', p.storage_path,
           'file_name', p.file_name,
           'alt', p.alt,
           'description', p.description,
           'width', p.width,
           'height', p.height,
           'aspect_ratio', p.aspect_ratio,
           'bytes', p.bytes,
           'taken_at', p.taken_at,
           'sort_order', p.sort_order,
           'created_at', p.created_at,
           'checksum8', p.checksum8,
           'thumbhash', p.thumbhash,
           'variants', p.variants,
           'ladder_rev', p.ladder_rev,
           'share_bytes', p.share_bytes,
           'delivery_bytes', p.delivery_bytes,
           'source_bytes', p.source_bytes,
           'files_at', p.files_at
         ) end
    from public.reviews r
    left join public.photos p
      on p.id = r.photo_id and p.gallery_id = r.gallery_id and p.status = 'ready' and not p.hidden
   where r.shown and not r.hidden
   order by r.pinned desc, r.created_at desc
   limit 200;
$$;

revoke all on function public.site_reviews() from public;
grant execute on function public.site_reviews() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The Studio
-- ---------------------------------------------------------------------------

-- Every review of the account, newest first, with what the Studio shows.
create or replace function public.studio_reviews(p_account uuid)
returns table (
  id            uuid,
  gallery_id    uuid,
  gallery_slug  text,
  gallery_title text,
  rating        integer,
  body          text,
  author_name   text,
  shown         boolean,
  hidden        boolean,
  pinned        boolean,
  reply         text,
  replied_at    timestamptz,
  locale        text,
  created_at    timestamptz,
  updated_at    timestamptz,
  photo         jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.studio_service_guard(p_account, null);
  return query
    select r.id, r.gallery_id, g.slug, coalesce(g.title, r.gallery_title), r.rating::integer, r.body,
           r.author_name, r.shown, r.hidden, r.pinned, r.reply, r.replied_at, r.locale,
           r.created_at, r.updated_at,
           case when p.id is null then null else jsonb_build_object(
             'id', p.id, 'gallery_id', p.gallery_id, 'storage_path', p.storage_path,
             'file_name', p.file_name, 'checksum8', p.checksum8, 'thumbhash', p.thumbhash,
             'variants', p.variants, 'ladder_rev', p.ladder_rev, 'files_at', p.files_at
           ) end
      from public.reviews r
      left join public.galleries g on g.id = r.gallery_id
      left join public.photos p on p.id = r.photo_id
     where r.account_id = p_account
     order by r.created_at desc
     limit 500;
end;
$$;

revoke all on function public.studio_reviews(uuid) from public, anon;
grant execute on function public.studio_reviews(uuid) to authenticated;

-- Every comment on the account's albums, newest first.
create or replace function public.studio_comments(p_account uuid)
returns table (
  id            uuid,
  gallery_id    uuid,
  gallery_slug  text,
  gallery_title text,
  photo_id      uuid,
  author_name   text,
  body          text,
  hidden        boolean,
  reply         text,
  replied_at    timestamptz,
  locale        text,
  created_at    timestamptz,
  photo         jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.studio_service_guard(p_account, null);
  return query
    select c.id, c.gallery_id, g.slug, g.title, c.photo_id, c.author_name, c.body, c.hidden,
           c.reply, c.replied_at, c.locale, c.created_at,
           case when p.id is null then null else jsonb_build_object(
             'id', p.id, 'gallery_id', p.gallery_id, 'storage_path', p.storage_path,
             'file_name', p.file_name, 'checksum8', p.checksum8, 'thumbhash', p.thumbhash,
             'variants', p.variants, 'ladder_rev', p.ladder_rev, 'files_at', p.files_at
           ) end
      from public.comments c
      join public.galleries g on g.id = c.gallery_id
      left join public.photos p on p.id = c.photo_id
     where c.account_id = p_account
     order by c.created_at desc
     limit 1000;
end;
$$;

revoke all on function public.studio_comments(uuid) from public, anon;
grant execute on function public.studio_comments(uuid) to authenticated;

-- Changes one review. p_patch holds any of:
--   hidden  boolean
--   pinned  boolean   (at most six pinned: studio:too_many_pinned)
--   reply   string    ('' removes it)
-- Refusals: studio:not_found, studio:invalid, studio:too_many_pinned.
create or replace function public.studio_set_review(p_account uuid, p_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reply text;
begin
  perform public.studio_service_guard(p_account, null);

  if not exists (select 1 from public.reviews r where r.id = p_id and r.account_id = p_account) then
    raise exception using errcode = 'P0001', message = 'studio:not_found';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or (p_patch ? 'hidden' and jsonb_typeof(p_patch -> 'hidden') <> 'boolean')
     or (p_patch ? 'pinned' and jsonb_typeof(p_patch -> 'pinned') <> 'boolean')
     or (p_patch ? 'reply' and jsonb_typeof(p_patch -> 'reply') <> 'string') then
    raise exception using errcode = 'P0001', message = 'studio:invalid';
  end if;

  if p_patch ? 'reply' then
    v_reply := nullif(btrim(p_patch ->> 'reply'), '');
    if v_reply is not null and char_length(v_reply) > 1000 then
      raise exception using errcode = 'P0001', message = 'studio:invalid';
    end if;
  end if;

  if coalesce((p_patch ->> 'pinned')::boolean, false)
     and (select count(*) from public.reviews r
           where r.account_id = p_account and r.pinned and r.id <> p_id) >= 6 then
    raise exception using errcode = 'P0001', message = 'studio:too_many_pinned';
  end if;

  update public.reviews r
     set hidden     = coalesce((p_patch ->> 'hidden')::boolean, r.hidden),
         pinned     = coalesce((p_patch ->> 'pinned')::boolean, r.pinned),
         reply      = case when p_patch ? 'reply' then v_reply else r.reply end,
         replied_at = case when p_patch ? 'reply' then (case when v_reply is null then null else now() end)
                           else r.replied_at end
   where r.id = p_id and r.account_id = p_account;
end;
$$;

revoke all on function public.studio_set_review(uuid, uuid, jsonb) from public, anon;
grant execute on function public.studio_set_review(uuid, uuid, jsonb) to authenticated;

create or replace function public.studio_delete_review(p_account uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.studio_service_guard(p_account, null);
  delete from public.reviews r where r.id = p_id and r.account_id = p_account;
  if not found then
    raise exception using errcode = 'P0001', message = 'studio:not_found';
  end if;
end;
$$;

revoke all on function public.studio_delete_review(uuid, uuid) from public, anon;
grant execute on function public.studio_delete_review(uuid, uuid) to authenticated;

-- Changes one comment. p_patch holds any of: hidden (boolean), reply (string,
-- '' removes it). Refusals: studio:not_found, studio:invalid.
create or replace function public.studio_set_comment(p_account uuid, p_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reply text;
begin
  perform public.studio_service_guard(p_account, null);

  if not exists (select 1 from public.comments c where c.id = p_id and c.account_id = p_account) then
    raise exception using errcode = 'P0001', message = 'studio:not_found';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or (p_patch ? 'hidden' and jsonb_typeof(p_patch -> 'hidden') <> 'boolean')
     or (p_patch ? 'reply' and jsonb_typeof(p_patch -> 'reply') <> 'string') then
    raise exception using errcode = 'P0001', message = 'studio:invalid';
  end if;

  if p_patch ? 'reply' then
    v_reply := nullif(btrim(p_patch ->> 'reply'), '');
    if v_reply is not null and char_length(v_reply) > 1000 then
      raise exception using errcode = 'P0001', message = 'studio:invalid';
    end if;
  end if;

  update public.comments c
     set hidden     = coalesce((p_patch ->> 'hidden')::boolean, c.hidden),
         reply      = case when p_patch ? 'reply' then v_reply else c.reply end,
         replied_at = case when p_patch ? 'reply' then (case when v_reply is null then null else now() end)
                           else c.replied_at end
   where c.id = p_id and c.account_id = p_account;
end;
$$;

revoke all on function public.studio_set_comment(uuid, uuid, jsonb) from public, anon;
grant execute on function public.studio_set_comment(uuid, uuid, jsonb) to authenticated;

create or replace function public.studio_delete_comment(p_account uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.studio_service_guard(p_account, null);
  delete from public.comments c where c.id = p_id and c.account_id = p_account;
  if not found then
    raise exception using errcode = 'P0001', message = 'studio:not_found';
  end if;
end;
$$;

revoke all on function public.studio_delete_comment(uuid, uuid) from public, anon;
grant execute on function public.studio_delete_comment(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

-- ---------------------------------------------------------------------------
-- What is there (the SQL editor shows these):
--
--   select rating, author_name, body, shown, hidden, pinned, gallery_title, created_at
--     from public.reviews order by created_at desc;
--
--   select g.title, c.author_name, c.body, c.photo_id is not null as on_photo, c.hidden, c.created_at
--     from public.comments c join public.galleries g on g.id = c.gallery_id
--    order by c.created_at desc;
--
-- To undo (every review and comment is deleted with it):
--
--   begin;
--   drop function if exists public.studio_delete_comment(uuid, uuid);
--   drop function if exists public.studio_set_comment(uuid, uuid, jsonb);
--   drop function if exists public.studio_delete_review(uuid, uuid);
--   drop function if exists public.studio_set_review(uuid, uuid, jsonb);
--   drop function if exists public.studio_comments(uuid);
--   drop function if exists public.studio_reviews(uuid);
--   drop function if exists public.site_reviews();
--   drop function if exists public.delete_client_review(uuid);
--   drop function if exists public.client_review(uuid);
--   drop function if exists public.save_client_review(uuid, integer, text, text, uuid, boolean, text);
--   drop function if exists public.delete_own_comment(uuid, text);
--   drop function if exists public.album_comments(text);
--   drop function if exists public.post_comment(text, uuid, text, text, text, text, text);
--   drop function if exists public.feedback_limit(text, integer, integer);
--   drop table if exists public.feedback_writes;
--   drop table if exists public.comments;
--   drop table if exists public.reviews;
--   delete from supabase_migrations.schema_migrations where version = '20261228120000';
--   notify pgrst, 'reload schema';
--   commit;
-- ---------------------------------------------------------------------------
