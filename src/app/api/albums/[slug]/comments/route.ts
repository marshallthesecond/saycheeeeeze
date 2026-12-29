// Comments on a portfolio album: read by anyone, written from an account
// (Marshall, 2026-12-29; for one day before that, by anyone with a name), and
// deleted by the person who wrote them. On the page at once.
//
//   - the account is the defence that matters: a comment has a person behind
//     it, from Google or Telegram;
//   - no links;
//   - limits in the database, per person: ten in ten minutes, sixty a day, and
//     three hundred a day on one album;
//   - the same words twice in the same place within the hour, refused;
//   - every comment goes to the photographer's Telegram with a Hide button.
//
// The album has to be one the site shows (getAlbumBySlug, which leaves out
// unpublished and hidden ones) and the photo one of its photos on the page.

import { NextResponse, after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getAlbumBySlug, type AlbumData } from "@/src/lib/albums";
import { feedbackReason, hashToken, notifyComment } from "@/src/lib/feedback";
import { COMMENT_BODY_MAX, hasLink, tidyText, type CommentView } from "@/src/lib/feedback-shared";
import { supabaseAdmin } from "@/src/lib/supabase";
import { currentVisitor, visitorOr } from "@/src/lib/visitor/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCALES = new Set(["en", "ru", "uz"]);
const NO_STORE = { "Cache-Control": "private, no-store" };

const STATUS: Record<string, number> = {
  signed_out: 401,
  not_found: 404,
  photo_not_found: 404,
  rate_limited: 429,
  duplicate: 409,
  notSetUp: 503,
  failed: 503,
};

const admin = () => supabaseAdmin() as unknown as SupabaseClient;

function answer(error: string, status = STATUS[error] ?? 400) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/** The album as the site shows it, or the answer to send. */
async function albumOf(slug: string): Promise<AlbumData | NextResponse> {
  try {
    const album = await getAlbumBySlug(slug);
    return album ?? answer("not_found", 404);
  } catch (e) {
    console.error(`[comments] album ${slug}: ${e instanceof Error ? e.message : String(e)}`);
    return answer("failed", 503);
  }
}

function viewOf(raw: Record<string, unknown>): CommentView {
  return {
    id: String(raw.id),
    photoId: typeof raw.photo_id === "string" ? raw.photo_id : null,
    name: String(raw.author_name ?? ""),
    body: String(raw.body ?? ""),
    reply: typeof raw.reply === "string" ? raw.reply : null,
    date: String(raw.created_at ?? ""),
    mine: raw.mine === true,
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [album, visitor] = await Promise.all([albumOf(slug), currentVisitor()]);
  if (album instanceof NextResponse) return album;

  const { data, error } = await admin().rpc("album_comments_for", { p_slug: album.slug, p_visitor: visitor?.id ?? null });
  if (error) {
    const reason = feedbackReason(error);
    // Before the migration there is no section at all rather than a broken one.
    if (reason === "notSetUp") return NextResponse.json({ comments: [], on: false }, { headers: NO_STORE });
    console.error(`[comments] ${slug}: ${error.message}`);
    return answer("failed", 503);
  }

  // Only photos the page shows: one left out of the Portfolio by the curation
  // file is still in the album in the database.
  const onPage = new Set(album.photos.map((p) => p.id).filter(Boolean));
  const comments = ((data ?? []) as Record<string, unknown>[])
    .map(viewOf)
    .filter((c) => c.photoId === null || onPage.has(c.photoId));
  return NextResponse.json({ comments, on: true }, { headers: NO_STORE });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const visitor = await visitorOr();
  if (typeof visitor === "string") return answer(visitor);

  let input: Record<string, unknown>;
  try {
    input = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return answer("bad_request");
  }

  const album = await albumOf(slug);
  if (album instanceof NextResponse) return album;

  const photoId = input.photoId ?? null;
  let photoNumber = 0;
  if (photoId !== null) {
    if (typeof photoId !== "string" || !UUID.test(photoId)) return answer("photo_not_found");
    photoNumber = album.photos.findIndex((p) => p.id === photoId) + 1;
    if (photoNumber === 0) return answer("photo_not_found");
  }

  const body = typeof input.body === "string" ? tidyText(input.body) : "";
  if (body.length < 2 || body.length > COMMENT_BODY_MAX) return answer("body");
  if (hasLink(body)) return answer("links");

  const locale = typeof input.locale === "string" && LOCALES.has(input.locale) ? input.locale : "ru";

  const { data, error } = await admin().rpc("post_visitor_comment", {
    p_visitor: visitor.id,
    p_slug: album.slug,
    p_photo: photoId,
    p_body: body,
    p_locale: locale,
  });
  if (error) {
    const reason = feedbackReason(error);
    if (reason === "failed") console.error(`[comments] post ${slug}: ${error.message}`);
    return answer(reason);
  }

  const comment = viewOf((data ?? {}) as Record<string, unknown>);
  const photo = photoNumber > 0 ? album.photos[photoNumber - 1] : null;
  after(() =>
    notifyComment({
      id: comment.id,
      albumTitle: album.title,
      albumSlug: album.slug,
      locale,
      photo: photo ? { number: photoNumber, fileName: photo.fileName ?? null } : null,
      name: comment.name,
      body: comment.body,
    }),
  );

  return NextResponse.json({ comment }, { status: 201, headers: NO_STORE });
}

/**
 * Deletes one's own: from the account, or, for the comments left without one
 * on 2026-12-28 and 29, with the token the browser that wrote it kept.
 */
export async function DELETE(request: Request) {
  let input: Record<string, unknown>;
  try {
    input = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return answer("bad_request");
  }
  const { id, ownerToken } = input;
  if (typeof id !== "string" || !UUID.test(id)) return answer("not_found");

  const byToken = typeof ownerToken === "string" && ownerToken.length >= 16;
  const visitor = byToken ? null : await visitorOr();
  if (typeof visitor === "string") return answer(visitor);

  const { data, error } = visitor
    ? await admin().rpc("delete_visitor_comment", { p_visitor: visitor.id, p_id: id })
    : await admin().rpc("delete_own_comment", { p_id: id, p_owner_hash: hashToken(String(ownerToken)) });
  if (error) {
    console.error(`[comments] delete ${id}: ${error.message}`);
    return answer(feedbackReason(error));
  }
  // Somebody else's, or already gone: the same answer either way.
  return data === true ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : answer("not_found");
}
