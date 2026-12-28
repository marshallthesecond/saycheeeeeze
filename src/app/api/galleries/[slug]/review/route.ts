// The review of one private client gallery: written, rewritten, or taken back
// by whoever holds its passkey. Marshall, 2026-12-28.
//
// The same gate as the mark route: the gallery has to exist, be live and
// private, and the visitor has to carry its signed cookie. A public client
// gallery has no gate, so anyone with its link could write the client's
// review, which is why reviews are for private ones only.
//
// The database checks everything again (save_client_review), and only the
// service key can call it. On the site at once, when the client allows it:
// the "reviews" cache tag is expired here, so About and Home show it on the
// next visit, and the photographer gets a Telegram message with a Hide button.

import { NextResponse, after } from "next/server";
import { cookies } from "next/headers";
import { revalidateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getClientGallery, type ClientGallery } from "@/src/lib/client-galleries";
import { accessCookieName, verifyAccessCookie } from "@/src/lib/gallery-access";
import { clientReviewFrom, feedbackReason, notifyReview } from "@/src/lib/feedback";
import { REVIEW_BODY_MAX, REVIEW_NAME_MAX, tidyName, tidyText } from "@/src/lib/feedback-shared";
import { supabaseAdmin } from "@/src/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCALES = new Set(["en", "ru", "uz"]);
const NO_STORE = { "Cache-Control": "private, no-store" };

const STATUS: Record<string, number> = {
  not_found: 404,
  photo_not_found: 404,
  rate_limited: 429,
  notSetUp: 503,
  failed: 503,
};

function answer(error: string, status = STATUS[error] ?? 400) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/** The gallery, when this visitor may write its review; otherwise the answer to send. */
async function gate(slug: string): Promise<ClientGallery | NextResponse> {
  const gallery = await getClientGallery(slug);
  if (!gallery || gallery.visibility !== "private") return answer("not_found", 404);
  if (gallery.expiresAt && new Date(gallery.expiresAt).getTime() <= Date.now()) return answer("expired", 410);
  const jar = await cookies();
  if (!verifyAccessCookie(gallery.slug, jar.get(accessCookieName(gallery.slug))?.value)) {
    return answer("locked", 401);
  }
  return gallery;
}

function expireReviews() {
  // At once, not stale-while-revalidate: the client goes to look.
  revalidateTag("reviews", { expire: 0 });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const gallery = await gate(slug);
  if (gallery instanceof NextResponse) return gallery;

  let input: Record<string, unknown>;
  try {
    input = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return answer("bad_request");
  }

  const rating = input.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) return answer("rating");

  const body = typeof input.body === "string" ? tidyText(input.body) : "";
  if (body.length < 1 || body.length > REVIEW_BODY_MAX) return answer("body");

  const name = typeof input.name === "string" ? tidyName(input.name) : "";
  if (name.length < 1 || name.length > REVIEW_NAME_MAX) return answer("name");

  const photoId = input.photoId ?? null;
  if (photoId !== null && (typeof photoId !== "string" || !UUID.test(photoId))) return answer("photo_not_found");

  if (typeof input.shown !== "boolean") return answer("invalid");
  const locale = typeof input.locale === "string" && LOCALES.has(input.locale) ? input.locale : "ru";

  const { data, error } = await (supabaseAdmin() as unknown as SupabaseClient).rpc("save_client_review", {
    p_gallery: gallery.id,
    p_rating: rating,
    p_body: body,
    p_name: name,
    p_photo: photoId,
    p_shown: input.shown,
    p_locale: locale,
  });
  if (error) {
    const reason = feedbackReason(error);
    if (reason === "failed") console.error(`[review] ${slug}: ${error.message}`);
    return answer(reason);
  }

  const review = clientReviewFrom(data);
  if (!review) return answer("failed", 503);

  expireReviews();
  const saved = data as { created?: boolean };
  after(() =>
    notifyReview({
      id: review.id,
      edited: saved.created === false,
      galleryTitle: gallery.title,
      rating: review.rating,
      name: review.name,
      body: review.body,
      shown: review.shown,
      withPhoto: review.photoId !== null,
    }),
  );

  return NextResponse.json({ review }, { status: saved.created === false ? 200 : 201, headers: NO_STORE });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const gallery = await gate(slug);
  if (gallery instanceof NextResponse) return gallery;

  const { data, error } = await (supabaseAdmin() as unknown as SupabaseClient).rpc("delete_client_review", {
    p_gallery: gallery.id,
  });
  if (error) {
    const reason = feedbackReason(error);
    if (reason === "failed") console.error(`[review] delete ${slug}: ${error.message}`);
    return answer(reason);
  }

  if (data === true) expireReviews();
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
