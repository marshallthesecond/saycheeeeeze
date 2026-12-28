"use server";

// What the Reviews page does: hide or show a review or a comment, pin a
// review to Home, reply, delete. Through studio_set_review / studio_set_comment
// and their delete twins (20261228120000_reviews_and_comments.sql), which
// check the signed-in member's account.
//
// A review is on About and Home, which are cached: the "reviews" tag is
// expired here and, when the Studio runs somewhere else, on the live site too.
// Comments are read fresh by every album page, so there is nothing to expire.

import { updateTag } from "next/cache";
import { alsoRefreshLiveSite } from "@/src/lib/studio/live-site";
import { requireStudio } from "@/src/lib/studio/session";
import { studioSupabase } from "@/src/lib/studio/supabase";
import type { Json } from "@/src/lib/database.types";

/** `error` is a key under `feedback.errors` in the Studio dictionaries. */
export type FeedbackResult = { ok: true } | { ok?: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPLY_MAX = 1000;

const REASONS: Record<string, string> = {
  not_found: "gone",
  invalid: "invalid",
  too_many_pinned: "tooManyPinned",
  not_signed_in: "failed",
};

function reasonOf(error: { message?: string; code?: string } | null): string {
  const match = /studio:([a-z_]+)/.exec(error?.message ?? "");
  if (match) return REASONS[match[1]] ?? "failed";
  if (error?.code === "PGRST202" || error?.code === "42883") return "notSetUp";
  return "failed";
}

export interface FeedbackPatch {
  hidden?: boolean;
  pinned?: boolean;
  /** "" removes the reply. */
  reply?: string;
}

function clean(patch: unknown, kind: "review" | "comment"): FeedbackPatch | null {
  if (!patch || typeof patch !== "object") return null;
  const p = patch as Record<string, unknown>;
  const out: FeedbackPatch = {};
  if ("hidden" in p) {
    if (typeof p.hidden !== "boolean") return null;
    out.hidden = p.hidden;
  }
  if ("pinned" in p) {
    if (kind !== "review" || typeof p.pinned !== "boolean") return null;
    out.pinned = p.pinned;
  }
  if ("reply" in p) {
    if (typeof p.reply !== "string" || p.reply.trim().length > REPLY_MAX) return null;
    out.reply = p.reply.replace(/\r\n?/g, "\n").trim();
  }
  return Object.keys(out).length > 0 ? out : null;
}

async function reviewsChanged() {
  updateTag("reviews");
  await alsoRefreshLiveSite("all");
}

export async function updateReview(id: unknown, patch: unknown): Promise<FeedbackResult> {
  const session = await requireStudio();
  const p = clean(patch, "review");
  if (typeof id !== "string" || !UUID.test(id) || !p) return { error: "invalid" };

  const supabase = await studioSupabase();
  const { error } = await supabase.rpc("studio_set_review", {
    p_account: session.account.id,
    p_id: id,
    p_patch: p as unknown as Json,
  });
  if (error) return { error: reasonOf(error) };
  await reviewsChanged();
  return { ok: true };
}

export async function deleteReview(id: unknown): Promise<FeedbackResult> {
  const session = await requireStudio();
  if (typeof id !== "string" || !UUID.test(id)) return { error: "invalid" };

  const supabase = await studioSupabase();
  const { error } = await supabase.rpc("studio_delete_review", { p_account: session.account.id, p_id: id });
  if (error) return { error: reasonOf(error) };
  await reviewsChanged();
  return { ok: true };
}

export async function updateComment(id: unknown, patch: unknown): Promise<FeedbackResult> {
  const session = await requireStudio();
  const p = clean(patch, "comment");
  if (typeof id !== "string" || !UUID.test(id) || !p) return { error: "invalid" };

  const supabase = await studioSupabase();
  const { error } = await supabase.rpc("studio_set_comment", {
    p_account: session.account.id,
    p_id: id,
    p_patch: p as unknown as Json,
  });
  if (error) return { error: reasonOf(error) };
  return { ok: true };
}

export async function deleteComment(id: unknown): Promise<FeedbackResult> {
  const session = await requireStudio();
  if (typeof id !== "string" || !UUID.test(id)) return { error: "invalid" };

  const supabase = await studioSupabase();
  const { error } = await supabase.rpc("studio_delete_comment", { p_account: session.account.id, p_id: id });
  if (error) return { error: reasonOf(error) };
  return { ok: true };
}
