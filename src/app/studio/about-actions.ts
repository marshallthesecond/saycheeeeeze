"use server";

// What the About me page does: save the profile pictures, list the photos
// that can be added, and make the album new pictures are uploaded into.
//
// Saving replaces the whole list through studio_set_profile_photos
// (20261221120000_profile_photos.sql) and is live at once: it expires the
// site's "albums" cache here and, when the Studio runs somewhere else, on the
// live site too.

import { updateTag } from "next/cache";
import { ABOUT_ALBUM_SLUG, PROFILE_PICTURES_MAX } from "@/src/lib/studio/config";
import { getStudioDictionary, translator } from "@/src/lib/studio/i18n";
import { alsoRefreshLiveSite } from "@/src/lib/studio/live-site";
import { getStudioLocale } from "@/src/lib/studio/locale";
import { profileChoices, type ProfilePhoto } from "@/src/lib/studio/profile";
import { requireStudio } from "@/src/lib/studio/session";
import { studioSupabase } from "@/src/lib/studio/supabase";
import type { Json } from "@/src/lib/database.types";

/** `error` is a key under `about.errors` in the Studio dictionaries. */
export type AboutResult = { ok: true } | { ok?: false; error: string };

const REASONS: Record<string, string> = {
  items: "invalid",
  too_many: "tooMany",
  photo_not_found: "photoGone",
  not_found: "failed",
  not_signed_in: "failed",
  not_member: "failed",
  slug_taken: "slugTaken",
  folder_taken: "folderTaken",
};

function reasonOf(error: { message?: string; code?: string } | null): string {
  const match = /studio:([a-z_]+)/.exec(error?.message ?? "");
  if (match) return REASONS[match[1]] ?? "failed";
  // The function is not in the database: the migration is not run yet.
  if (error?.code === "PGRST202" || error?.code === "42883") return "notSetUp";
  return "failed";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PictureInput {
  photo: string;
  x: number;
  y: number;
}

function clean(items: unknown): PictureInput[] | null {
  if (!Array.isArray(items) || items.length > PROFILE_PICTURES_MAX) return null;
  const seen = new Set<string>();
  const out: PictureInput[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") return null;
    const { photo, x, y } = item as Record<string, unknown>;
    if (typeof photo !== "string" || !UUID.test(photo) || seen.has(photo)) return null;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < 0 || x > 100 || y < 0 || y > 100) return null;
    seen.add(photo);
    out.push({ photo, x: Math.round(x), y: Math.round(y) });
  }
  return out;
}

/** The whole list, in order. An empty list sends the site back to the pictures in the code. */
export async function saveProfilePictures(items: unknown): Promise<AboutResult> {
  const session = await requireStudio();
  const list = clean(items);
  if (!list) return { error: Array.isArray(items) && items.length > PROFILE_PICTURES_MAX ? "tooMany" : "invalid" };

  const supabase = await studioSupabase();
  const { error } = await supabase.rpc("studio_set_profile_photos", {
    p_account: session.account.id,
    p_items: list as unknown as Json,
  });
  if (error) return { error: reasonOf(error) };

  updateTag("albums");
  await alsoRefreshLiveSite("all");
  return { ok: true };
}

/** The photos that can be added, for the picker. Loaded when it opens: there can be hundreds. */
export async function listProfileChoices(firstAlbumId?: string): Promise<ProfilePhoto[] | { error: string }> {
  const session = await requireStudio();
  try {
    return await profileChoices(session, typeof firstAlbumId === "string" && UUID.test(firstAlbumId) ? firstAlbumId : undefined);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return { error: "failed" };
  }
}

/**
 * Makes the album new profile pictures are uploaded into: "About me", not
 * published, so its photos are not on the Portfolio. Its title is in the
 * Studio's language; the page finds it by its address.
 */
export async function createAboutAlbum(): Promise<AboutResult> {
  const session = await requireStudio();
  const t = translator(await getStudioDictionary(await getStudioLocale()));

  const supabase = await studioSupabase();
  const { error } = await supabase.rpc("studio_create_gallery", {
    p_account_id: session.account.id,
    p_kind: "album",
    p_title: t("about.upload.albumTitle"),
    p_slug: ABOUT_ALBUM_SLUG,
    p_category: "About",
  });
  if (error) return { error: reasonOf(error) };

  // Not published, so nothing on the site changed and no cache needs
  // expiring. The page asks for a refresh and finds it by its address.
  return { ok: true };
}
