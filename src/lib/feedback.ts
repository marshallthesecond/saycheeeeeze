// Reviews and comments: the server side. What the pages read, and the messages
// to Telegram.
//
// The tables and functions are in 20261228120000_reviews_and_comments.sql;
// what the browser shares with this, in feedback-shared.ts. Writes go through
// the API routes (api/galleries/[slug]/review, api/albums/[slug]/comments),
// which call the database with the service key after their own checks.

import "server-only";
import { unstable_cache } from "next/cache";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { photoFromRow } from "./albums";
import { esc, hideButton, sendToAdmin, starLine } from "./admin-telegram";
import type { ClientReviewView, ReviewView } from "./feedback-shared";
import { SITE_URL } from "./seo";
import { supabaseAdmin, supabaseRead, withRetry } from "./supabase";

const untypedAdmin = () => supabaseAdmin() as unknown as SupabaseClient;

/** The function is not in the database: 20261228120000 has not been run. */
export function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error && (error.code === "PGRST202" || error.code === "42883"));
}

/**
 * A refusal from the database as one word: "name", "links", "rate_limited",
 * the reasons the functions raise as feedback:<reason>. "notSetUp" before the
 * migration, "failed" for anything else.
 */
export function feedbackReason(error: { code?: string; message?: string } | null): string {
  const match = /feedback:([a-z_]+)/.exec(error?.message ?? "");
  if (match) return match[1];
  if (isMissingFunction(error)) return "notSetUp";
  return "failed";
}

// ---------------------------------------------------------------------------
// The site's reviews
// ---------------------------------------------------------------------------

/**
 * Every review on the site, pinned first, then newest. One account today, so
 * the first account's are the list (as with the profile pictures).
 *
 * Tagged "reviews": a review written, edited or deleted, a Telegram tap, and
 * every change in the Studio expire it.
 */
const loadSiteReviews = unstable_cache(
  async (): Promise<ReviewView[]> => {
    const { data, error } = await supabaseRead().rpc("site_reviews");
    if (error) {
      if (isMissingFunction(error)) return [];
      throw new Error(`Supabase: failed to load the reviews: ${error.message}`);
    }
    const rows = data ?? [];
    const account = rows[0]?.account_id;
    return rows
      .filter((r) => r.account_id === account)
      .map((r) => ({
        id: r.id,
        rating: r.rating,
        body: r.body,
        name: r.author_name,
        date: r.created_at,
        reply: r.reply,
        pinned: r.pinned,
        photo: r.photo && typeof r.photo === "object" ? photoFromRow(r.photo) : null,
      }));
  },
  ["site-reviews"],
  { revalidate: 3600, tags: ["reviews"] },
);

/** The reviews, or none when the database cannot be reached: a page without
 *  its reviews is better than a page that does not build. */
export async function getSiteReviews(): Promise<ReviewView[]> {
  try {
    return await withRetry("reviews", loadSiteReviews);
  } catch (e) {
    console.warn(`[reviews] Could not load the reviews: ${e instanceof Error ? e.message : String(e)}`);
    return [];
  }
}

// ---------------------------------------------------------------------------
// A client gallery's own review
// ---------------------------------------------------------------------------

/** The review of one gallery, for its page. Null when there is none, before
 *  the migration, or when the database does not answer. */
export async function getClientReview(galleryId: string): Promise<ClientReviewView | null> {
  const { data, error } = await untypedAdmin().rpc("client_review", { p_gallery: galleryId });
  if (error) {
    if (!isMissingFunction(error)) console.error(`[reviews] client_review ${galleryId}: ${error.message}`);
    return null;
  }
  return data ? clientReviewFrom(data) : null;
}

export function clientReviewFrom(raw: unknown): ClientReviewView | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string") return null;
  return {
    id: r.id,
    rating: Number(r.rating) || 0,
    body: String(r.body ?? ""),
    name: String(r.author_name ?? ""),
    photoId: typeof r.photo_id === "string" ? r.photo_id : null,
    shown: r.shown !== false,
    reply: typeof r.reply === "string" ? r.reply : null,
    date: String(r.created_at ?? ""),
  };
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

/** For the comments of 2026-12-28 and 29, left without an account: the browser
 *  that wrote one kept a token that lets it delete it. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ---------------------------------------------------------------------------
// Telegram
// ---------------------------------------------------------------------------

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export async function notifyComment(n: {
  id: string;
  albumTitle: string;
  albumSlug: string;
  locale: string;
  /** 1-based, in the album's order, and the file it is. Null: the whole album. */
  photo: { number: number; fileName: string | null } | null;
  name: string;
  body: string;
}): Promise<void> {
  const where = n.photo
    ? `on photo ${n.photo.number}${n.photo.fileName ? ` (${esc(n.photo.fileName)})` : ""}`
    : "on the whole album";
  const text = [
    `💬 <b>New comment</b> · ${esc(n.albumTitle)}`,
    `<i>${where}</i>`,
    ``,
    `👤 ${esc(n.name)}`,
    esc(clip(n.body, 900)),
  ].join("\n");
  const url = `${SITE_URL}/${n.locale}/albums/${encodeURIComponent(n.albumSlug)}#comments`;
  await sendToAdmin(text, [[hideButton("cm", n.id, false)], [{ text: "↗ Open the album", url }]]);
}

export async function notifyReview(n: {
  id: string;
  edited: boolean;
  galleryTitle: string;
  rating: number;
  name: string;
  body: string;
  shown: boolean;
  withPhoto: boolean;
}): Promise<void> {
  const text = [
    `${starLine(n.rating)} <b>${n.edited ? "Review edited" : "New review"}</b> · ${esc(n.galleryTitle)}`,
    ``,
    `👤 ${esc(n.name)}`,
    esc(clip(n.body, 900)),
    ``,
    n.shown
      ? `<i>On the site now${n.withPhoto ? ", with a photo" : ""}.</i>`
      : `<i>Only for you: not on the site.</i>`,
  ].join("\n");
  const rows = n.shown ? [[hideButton("rv", n.id, false)]] : [];
  await sendToAdmin(text, [...rows, [{ text: "↗ Reviews in the Studio", url: `${SITE_URL}/studio/reviews` }]]);
}
