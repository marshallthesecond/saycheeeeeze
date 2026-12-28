// The Studio's Reviews page: every review and every comment of the account,
// newest first, through studio_reviews() and studio_comments()
// (20261228120000_reviews_and_comments.sql). The changes are in
// app/studio/feedback-actions.ts.

import "server-only";

import { nextExpiry } from "@/src/lib/bunny-sign";
import type { LadderSources } from "@/src/lib/ladder";
import { originalUrl } from "@/src/lib/photo-files";
import { coverLadder, type CoverRow } from "./galleries";
import type { StudioSession } from "./session";
import { studioSupabase } from "./supabase";

/** The migration is not run yet: the page says so instead of failing. */
export class FeedbackNotSetUp extends Error {}

export interface StudioFeedbackPhoto {
  ladder?: LadderSources;
  /** The file itself, for a photo the worker has not made smaller copies of yet. */
  src?: string;
  thumbhash?: string;
  fileName: string;
}

export interface StudioReview {
  id: string;
  galleryId: string | null;
  gallerySlug: string | null;
  galleryTitle: string;
  rating: number;
  body: string;
  name: string;
  /** The client's choice: false, only the photographer sees it. */
  shown: boolean;
  hidden: boolean;
  pinned: boolean;
  reply: string | null;
  locale: string;
  date: string;
  /** The date as the page prints it, made on the server (formatWhen). */
  when?: string;
  updatedAt: string;
  photo: StudioFeedbackPhoto | null;
}

export interface StudioComment {
  id: string;
  galleryId: string;
  gallerySlug: string;
  galleryTitle: string;
  photoId: string | null;
  name: string;
  body: string;
  hidden: boolean;
  reply: string | null;
  locale: string;
  date: string;
  /** The date as the page prints it, made on the server (formatWhen). */
  when?: string;
  photo: StudioFeedbackPhoto | null;
}

function missing(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === "PGRST202" || error.code === "42883"));
}

function photoOf(raw: unknown, kind: "album" | "client", expiresAt: number): StudioFeedbackPhoto | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as CoverRow & { file_name?: string | null };
  if (typeof row.id !== "string") return null;
  const ladder = coverLadder(kind, row, expiresAt);
  return {
    ladder,
    src: ladder || !row.storage_path ? undefined : originalUrl(row.storage_path, expiresAt) || undefined,
    thumbhash: row.thumbhash ?? undefined,
    fileName: row.file_name ?? row.storage_path?.split("/").pop() ?? "",
  };
}

export async function listStudioReviews(session: StudioSession): Promise<StudioReview[]> {
  const supabase = await studioSupabase();
  const { data, error } = await supabase.rpc("studio_reviews", { p_account: session.account.id });
  if (missing(error)) throw new FeedbackNotSetUp();
  if (error) throw new Error(`Studio: could not load the reviews: ${error.message}`);
  const expiresAt = nextExpiry();
  return (data ?? []).map((r) => ({
    id: r.id,
    galleryId: r.gallery_id,
    gallerySlug: r.gallery_slug,
    galleryTitle: r.gallery_title,
    rating: r.rating,
    body: r.body,
    name: r.author_name,
    shown: r.shown,
    hidden: r.hidden,
    pinned: r.pinned,
    reply: r.reply,
    locale: r.locale,
    date: r.created_at,
    updatedAt: r.updated_at,
    photo: photoOf(r.photo, "client", expiresAt),
  }));
}

export async function listStudioComments(session: StudioSession): Promise<StudioComment[]> {
  const supabase = await studioSupabase();
  const { data, error } = await supabase.rpc("studio_comments", { p_account: session.account.id });
  if (missing(error)) throw new FeedbackNotSetUp();
  if (error) throw new Error(`Studio: could not load the comments: ${error.message}`);
  const expiresAt = nextExpiry();
  return (data ?? []).map((c) => ({
    id: c.id,
    galleryId: c.gallery_id,
    gallerySlug: c.gallery_slug,
    galleryTitle: c.gallery_title,
    photoId: c.photo_id,
    name: c.author_name,
    body: c.body,
    hidden: c.hidden,
    reply: c.reply,
    locale: c.locale,
    date: c.created_at,
    photo: photoOf(c.photo, "album", expiresAt),
  }));
}
