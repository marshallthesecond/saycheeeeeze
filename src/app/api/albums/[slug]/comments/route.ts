// Comments on a portfolio album: read, written, and deleted by the person who
// wrote them. Marshall, 2026-12-28: anyone with a name, on the page at once.
//
// On at once means the defences are here rather than in a queue:
//
//   - a hidden field no person fills in (the honeypot): filled, nothing is
//     saved and the answer looks like success;
//   - a form token handed out with the comments: a comment needs one that is
//     at least three seconds old and signed by the site, so a script cannot
//     post without loading the page first and waiting;
//   - no links, in the name or the words;
//   - limits in the database, by the hashed address: five in ten minutes,
//     thirty a day, and three hundred a day on one album;
//   - the same words twice from one address within the hour, refused;
//   - every comment goes to the photographer's Telegram with a Hide button.
//
// The album has to be one the site shows (getAlbumBySlug, which leaves out
// unpublished and hidden ones) and the photo one of its photos on the page.

import { NextResponse, after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getAlbumBySlug, type AlbumData } from "@/src/lib/albums";
import { clientIp } from "@/src/lib/gallery-access";
import {
  checkFormToken,
  feedbackReason,
  hashIp,
  hashToken,
  issueFormToken,
  newOwnerToken,
  notifyComment,
} from "@/src/lib/feedback";
import {
  COMMENT_BODY_MAX,
  COMMENT_NAME_MAX,
  hasLink,
  tidyName,
  tidyText,
  type CommentView,
} from "@/src/lib/feedback-shared";
import { supabaseAdmin, supabaseRead } from "@/src/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCALES = new Set(["en", "ru", "uz"]);
const NO_STORE = { "Cache-Control": "private, no-store" };

const STATUS: Record<string, number> = {
  not_found: 404,
  photo_not_found: 404,
  rate_limited: 429,
  duplicate: 409,
  stale: 409,
  notSetUp: 503,
  failed: 503,
};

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
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const album = await albumOf(slug);
  if (album instanceof NextResponse) return album;

  const { data, error } = await supabaseRead().rpc("album_comments", { p_slug: album.slug });
  const reason = error ? feedbackReason(error) : null;
  if (error && reason !== "notSetUp") {
    console.error(`[comments] ${slug}: ${error.message}`);
    return answer("failed", 503);
  }

  // Only photos the page shows: one left out of the Portfolio by the curation
  // file is still in the album in the database.
  const onPage = new Set(album.photos.map((p) => p.id).filter(Boolean));
  const comments = (data ?? [])
    .map((row) => viewOf(row as unknown as Record<string, unknown>))
    .filter((c) => c.photoId === null || onPage.has(c.photoId));

  return NextResponse.json(
    // No token before the migration: the form says comments are not on yet.
    { comments, token: reason === "notSetUp" ? null : issueFormToken(album.slug) },
    { headers: NO_STORE },
  );
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let input: Record<string, unknown>;
  try {
    input = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return answer("bad_request");
  }

  // The honeypot. A person never sees it; a script fills in every field.
  if (typeof input.website === "string" && input.website.trim() !== "") {
    return NextResponse.json({ comment: null }, { status: 202, headers: NO_STORE });
  }

  const album = await albumOf(slug);
  if (album instanceof NextResponse) return album;

  const form = checkFormToken(album.slug, input.token);
  if (form === "bad") return answer("form");
  if (form === "early") return answer("early", 425);
  if (form === "stale") return answer("stale");

  const photoId = input.photoId ?? null;
  let photoNumber = 0;
  if (photoId !== null) {
    if (typeof photoId !== "string" || !UUID.test(photoId)) return answer("photo_not_found");
    photoNumber = album.photos.findIndex((p) => p.id === photoId) + 1;
    if (photoNumber === 0) return answer("photo_not_found");
  }

  const name = typeof input.name === "string" ? tidyName(input.name) : "";
  if (name.length < 1 || name.length > COMMENT_NAME_MAX) return answer("name");
  const body = typeof input.body === "string" ? tidyText(input.body) : "";
  if (body.length < 2 || body.length > COMMENT_BODY_MAX) return answer("body");
  if (hasLink(name) || hasLink(body)) return answer("links");

  const locale = typeof input.locale === "string" && LOCALES.has(input.locale) ? input.locale : "ru";
  const ownerToken = newOwnerToken();

  const { data, error } = await (supabaseAdmin() as unknown as SupabaseClient).rpc("post_comment", {
    p_slug: album.slug,
    p_photo: photoId,
    p_name: name,
    p_body: body,
    p_locale: locale,
    p_ip_hash: hashIp(clientIp(request.headers)),
    p_owner_hash: hashToken(ownerToken),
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

  return NextResponse.json({ comment, ownerToken }, { status: 201, headers: NO_STORE });
}

export async function DELETE(request: Request) {
  let input: Record<string, unknown>;
  try {
    input = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return answer("bad_request");
  }
  const { id, ownerToken } = input;
  if (typeof id !== "string" || !UUID.test(id) || typeof ownerToken !== "string" || ownerToken.length < 16) {
    return answer("not_found", 404);
  }

  const { data, error } = await (supabaseAdmin() as unknown as SupabaseClient).rpc("delete_own_comment", {
    p_id: id,
    p_owner_hash: hashToken(ownerToken),
  });
  if (error) {
    console.error(`[comments] delete ${id}: ${error.message}`);
    return answer(feedbackReason(error));
  }
  // Not the writer's (or already gone): the same answer either way.
  return data === true ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : answer("not_found", 404);
}
