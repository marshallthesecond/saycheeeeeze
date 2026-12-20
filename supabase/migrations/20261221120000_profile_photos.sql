-- The profile pictures on the About page, chosen in the Studio (About me ->
-- Profile pictures). Marshall, 2026-12-20.
--
-- Until now they were files in the code (public/pfps, listed in
-- src/lib/pfps.ts), so a change meant a commit and a deploy. Now:
--
--   profile_photos         the chosen photos, in order, each with the point the
--                          page crops around (focus_x, focus_y, in percent)
--   studio_set_profile_photos   replace the whole list, for members
--   profile_pictures       what the About page reads, for anyone
--
-- Only album photos can be chosen, never a client's. The album does NOT have
-- to be published: portraits of the photographer usually sit in an album of
-- their own that is not on the site (the Studio's "About me" album, made the
-- first time pictures are uploaded there). Visitors cannot read an unpublished
-- album's photos through the photos table, so the page reads them through
-- profile_pictures(), which returns the chosen ones and nothing else.
--
-- No rows: the site shows the pictures in the code, as before.
--
-- RUN THE WHOLE FILE AT ONCE, including begin/commit, AFTER
-- 20261120120000_service_content.sql. It is re-runnable. Then record it:
--
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261221120000', 'profile_photos');

begin;

do $$
begin
  if to_regprocedure('public.studio_service_guard(uuid, text)') is null then
    raise exception 'Run 20261120120000_service_content.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The table
-- ---------------------------------------------------------------------------

create table if not exists public.profile_photos (
  account_id uuid not null references public.accounts(id) on delete cascade,
  photo_id   uuid not null references public.photos(id) on delete cascade,
  position   integer not null,
  focus_x    smallint not null default 50,
  focus_y    smallint not null default 50,
  created_at timestamptz not null default now(),
  primary key (account_id, photo_id),
  constraint profile_photos_focus check (focus_x between 0 and 100 and focus_y between 0 and 100)
);

create index if not exists profile_photos_order_idx on public.profile_photos (account_id, position);
create index if not exists profile_photos_photo_idx on public.profile_photos (photo_id);

alter table public.profile_photos enable row level security;

-- Members read their own list (the Studio). Visitors read nothing here: the
-- page goes through profile_pictures() below.
drop policy if exists "profile_photos: members read their account" on public.profile_photos;
create policy "profile_photos: members read their account"
  on public.profile_photos for select
  to authenticated
  using (account_id in (select public.my_account_ids()));

-- Written only through studio_set_profile_photos. Explicit, so it is the same
-- under the old and the new Supabase default for new tables. service_role for
-- the worker's daily database copy, which takes every table.
revoke all on public.profile_photos from public, anon, authenticated;
grant select on public.profile_photos to authenticated;
grant all on public.profile_photos to service_role;

-- ---------------------------------------------------------------------------
-- Save: the whole list at once
-- ---------------------------------------------------------------------------

-- p_items: [{"photo": "<uuid>", "x": 50, "y": 30}, ...] in the order the page
-- shows them. An empty list clears it (the site goes back to the code's).
--
-- Refusals (studio:<reason>):
--   not_signed_in, not_found   from the guard
--   items                      not a list of {photo, x, y}, or a photo twice
--   too_many                   more than 12
--   photo_not_found            not a photo in one of this account's albums
create or replace function public.studio_set_profile_photos(
  p_account uuid,
  p_items   jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item  jsonb;
  v_photo uuid;
  v_x     integer;
  v_y     integer;
  v_seen  uuid[] := '{}';
  v_pos   integer := 0;
begin
  perform public.studio_service_guard(p_account, null);

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception using errcode = 'P0001', message = 'studio:items';
  end if;
  if jsonb_array_length(p_items) > 12 then
    raise exception using errcode = 'P0001', message = 'studio:too_many';
  end if;

  -- Check every item before changing anything.
  for v_item in select value from jsonb_array_elements(p_items) loop
    -- coalesce: a missing key is NULL, and NULL <> 'number' is not true.
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(jsonb_typeof(v_item -> 'photo'), '') <> 'string'
       or (v_item ->> 'photo') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(jsonb_typeof(v_item -> 'x'), '') <> 'number'
       or coalesce(jsonb_typeof(v_item -> 'y'), '') <> 'number' then
      raise exception using errcode = 'P0001', message = 'studio:items';
    end if;
    v_photo := (v_item ->> 'photo')::uuid;
    if (v_item ->> 'x')::numeric not between 0 and 100 or (v_item ->> 'y')::numeric not between 0 and 100 then
      raise exception using errcode = 'P0001', message = 'studio:items';
    end if;
    if v_photo = any (v_seen) then
      raise exception using errcode = 'P0001', message = 'studio:items';
    end if;
    v_seen := v_seen || v_photo;

    if not exists (
      select 1
        from public.photos p
        join public.galleries g on g.id = p.gallery_id
       where p.id = v_photo
         and g.account_id = p_account
         and g.kind = 'album'
         and p.status = 'ready'
    ) then
      raise exception using errcode = 'P0001', message = 'studio:photo_not_found';
    end if;
  end loop;

  delete from public.profile_photos where account_id = p_account;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_pos := v_pos + 1;
    v_x := round((v_item ->> 'x')::numeric);
    v_y := round((v_item ->> 'y')::numeric);
    insert into public.profile_photos (account_id, photo_id, position, focus_x, focus_y)
    values (p_account, (v_item ->> 'photo')::uuid, v_pos, v_x, v_y);
  end loop;

  return v_pos;
end;
$$;

revoke all on function public.studio_set_profile_photos(uuid, jsonb) from public, anon;
grant execute on function public.studio_set_profile_photos(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Read: what the About page shows
-- ---------------------------------------------------------------------------

-- The chosen photos, in order, with the columns the site builds a photo from
-- (the same list src/lib/albums.ts selects for an album). Album photos only:
-- a photo moved into a client gallery since it was chosen drops out here.
create or replace function public.profile_pictures()
returns table (
  account_id uuid,
  "position" integer,
  focus_x    integer,
  focus_y    integer,
  photo      jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select pp.account_id,
         pp.position,
         pp.focus_x::integer,
         pp.focus_y::integer,
         jsonb_build_object(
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
         )
    from public.profile_photos pp
    join public.photos p on p.id = pp.photo_id
    join public.galleries g on g.id = p.gallery_id
   where g.kind = 'album'
     and g.account_id = pp.account_id
   order by pp.account_id, pp.position;
$$;

revoke all on function public.profile_pictures() from public;
grant execute on function public.profile_pictures() to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;

-- ---------------------------------------------------------------------------
-- What the list holds now (the SQL editor shows this):
--
--   select pp.position, p.storage_path, pp.focus_x, pp.focus_y, g.title, g.is_published
--     from public.profile_photos pp
--     join public.photos p on p.id = pp.photo_id
--     join public.galleries g on g.id = p.gallery_id
--    order by pp.position;
--
-- To undo (the site goes back to the pictures in the code):
--
--   begin;
--   drop function if exists public.profile_pictures();
--   drop function if exists public.studio_set_profile_photos(uuid, jsonb);
--   drop table if exists public.profile_photos;
--   delete from supabase_migrations.schema_migrations where version = '20261221120000';
--   notify pgrst, 'reload schema';
--   commit;
-- ---------------------------------------------------------------------------
