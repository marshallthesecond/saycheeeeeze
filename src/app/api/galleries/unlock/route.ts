// Trades a passkey for a way in: a cookie, or for someone signed in, the
// gallery on their account. The only endpoint that accepts a secret, so it
// stays small on purpose: parse, check, let in, done.
//
// Node runtime, not edge — gallery-access.ts uses node:crypto.

import { NextResponse } from "next/server";
import { cookies } from "next/headers";

import {
  checkPasskey,
  clientIp,
  issueAccessCookie,
} from "@/src/lib/gallery-access";
import { saveGalleries } from "@/src/lib/visitor/data";
import { currentVisitor } from "@/src/lib/visitor/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CODE_LENGTH = 128;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const { slug, code } = (body ?? {}) as { slug?: unknown; code?: unknown };

  if (
    typeof slug !== "string" ||
    typeof code !== "string" ||
    !slug ||
    code.length > MAX_CODE_LENGTH
  ) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const result = await checkPasskey(slug, code, clientIp(request.headers));

  if (result === "rate_limited") {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  if (result === "unavailable") {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (result === "invalid") {
    return NextResponse.json({ error: "invalid" }, { status: 401 });
  }

  // Signed in: the gallery goes on the account, which then opens it on every
  // device and without the code. No cookie as well: taking the person off the
  // gallery in the Studio has to close it for them, and a cookie would keep
  // it open for thirty days. If saving failed, the cookie as for anyone else.
  const visitor = await currentVisitor();
  if (visitor && (await saveGalleries(visitor.id, [slug])).length > 0) {
    return NextResponse.json({ ok: true, saved: true });
  }

  const cookie = issueAccessCookie(slug);
  const jar = await cookies();

  jar.set(cookie.name, cookie.value, {
    httpOnly: true,       // JavaScript on the page never needs to read this
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",      // survives arriving from a Telegram link
    path: "/",
    maxAge: cookie.maxAge,
  });

  return NextResponse.json({ ok: true });
}