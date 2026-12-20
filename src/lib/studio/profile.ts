// The About me page of the Studio: the profile pictures as saved, the photos
// that can be added, and the album new ones are uploaded into.
//
// Read as the signed-in photographer: members read their own list and every
// photo of their albums, published or not
// (20261221120000_profile_photos.sql).

import "server-only";

import { nextExpiry } from "@/src/lib/bunny-sign";
import { COVER_COLUMNS, coverLadder, type CoverRow } from "./galleries";
import type { StudioSession } from "./session";
import { studioSupabase } from "./supabase";
import type { ServicePhoto } from "./services";

/** A photo the About me page shows: in the list, in the picker, in the upload album. */
export interface ProfilePhoto extends ServicePhoto {
  albumId: string;
  /** Its album is on the site. */
  albumPublished: boolean;
}

/** One saved picture: the photo and where the page crops around, in percent. */
export interface ProfileItem {
  photo: ProfilePhoto;
  x: number;
  y: number;
}

export class ProfileNotSetUp extends Error {
  constructor() {
    super("The About me page needs supabase/migrations/20261221120000_profile_photos.sql.");
  }
}

function isMissing(error: { code?: string; message?: string }): boolean {
  return error.code === "PGRST205" || error.code === "42P01" || /profile_photos/.test(error.message ?? "");
}

const COLUMNS = `${COVER_COLUMNS}, file_name, width, height, sort_order, galleries!inner(id, title, kind, is_published, account_id)`;

type Row = CoverRow & {
  file_name: string | null;
  width?: number | null;
  height?: number | null;
  galleries: unknown;
};

function galleryOf(row: Row): { id: string; title: string; is_published: boolean } | null {
  const g = Array.isArray(row.galleries) ? row.galleries[0] : row.galleries;
  if (!g || typeof g !== "object") return null;
  const { id, title, is_published } = g as Record<string, unknown>;
  return typeof id === "string" ? { id, title: typeof title === "string" ? title : "", is_published: is_published === true } : null;
}

function toProfilePhoto(row: Row, expiresAt: number): ProfilePhoto {
  const g = galleryOf(row);
  return {
    id: row.id,
    path: row.storage_path,
    fileName: row.file_name ?? row.storage_path.split("/").pop() ?? "",
    ladder: coverLadder("album", row, expiresAt),
    thumbhash: row.thumbhash ?? undefined,
    ...(row.width && row.height ? { width: row.width, height: row.height } : {}),
    album: g?.title ?? "",
    albumId: g?.id ?? "",
    albumPublished: g?.is_published ?? false,
  };
}

/**
 * The saved pictures, in order. Throws ProfileNotSetUp before the migration.
 * A row whose photo can no longer be read (moved into a client gallery) is
 * left out, as the site leaves it out.
 */
export async function listProfileItems(session: StudioSession): Promise<ProfileItem[]> {
  const supabase = await studioSupabase();
  const { data, error } = await supabase
    .from("profile_photos")
    .select("photo_id, position, focus_x, focus_y")
    .eq("account_id", session.account.id)
    .order("position", { ascending: true });
  if (error) {
    if (isMissing(error)) throw new ProfileNotSetUp();
    throw new Error(`Studio: could not load the profile pictures: ${error.message}`);
  }
  const rows = data ?? [];
  if (rows.length === 0) return [];

  const photos = await supabase
    .from("photos")
    .select(COLUMNS)
    .in(
      "id",
      rows.map((r) => r.photo_id),
    )
    .eq("galleries.account_id", session.account.id)
    .eq("galleries.kind", "album");
  if (photos.error) throw new Error(`Studio: could not load the profile pictures: ${photos.error.message}`);

  const expiresAt = nextExpiry();
  const byId = new Map((photos.data ?? []).map((r) => [r.id, toProfilePhoto(r as Row, expiresAt)]));
  return rows.flatMap((r) => {
    const photo = byId.get(r.photo_id);
    return photo ? [{ photo, x: r.focus_x, y: r.focus_y }] : [];
  });
}

/**
 * Every finished photo in the account's albums, published or not, for the
 * picker. The upload album first, then the others by title.
 */
export async function profileChoices(session: StudioSession, firstAlbumId?: string): Promise<ProfilePhoto[]> {
  const supabase = await studioSupabase();
  const { data, error } = await supabase
    .from("photos")
    .select(COLUMNS)
    .eq("galleries.account_id", session.account.id)
    .eq("galleries.kind", "album")
    .eq("status", "ready")
    .order("gallery_id", { ascending: true })
    .order("sort_order", { ascending: true })
    .limit(2000);
  if (error) throw new Error(`Studio: could not load the album photos: ${error.message}`);
  const expiresAt = nextExpiry();
  const rank = (p: ProfilePhoto) => (p.albumId === firstAlbumId ? 0 : 1);
  return (data ?? [])
    .map((r) => toProfilePhoto(r as Row, expiresAt))
    .sort((a, b) => rank(a) - rank(b) || a.album.localeCompare(b.album) || (a.albumId < b.albumId ? -1 : a.albumId > b.albumId ? 1 : 0));
}

/** The finished photos of one album, in its order: the upload album's strip. */
export async function albumPhotos(session: StudioSession, albumId: string): Promise<ProfilePhoto[]> {
  const supabase = await studioSupabase();
  const { data, error } = await supabase
    .from("photos")
    .select(COLUMNS)
    .eq("gallery_id", albumId)
    .eq("galleries.account_id", session.account.id)
    .eq("status", "ready")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true })
    .limit(500);
  if (error) throw new Error(`Studio: could not load the album's photos: ${error.message}`);
  const expiresAt = nextExpiry();
  return (data ?? []).map((r) => toProfilePhoto(r as Row, expiresAt));
}
