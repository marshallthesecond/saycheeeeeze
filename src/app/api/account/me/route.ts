// Who is signed in, for the pages that are built once and cached: they ask
// from the browser, and only when the hint cookie says there is somebody.

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getVisitor } from "@/src/lib/visitor/session";
import { VISITOR_HINT_COOKIE, type VisitorView } from "@/src/lib/visitor/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET() {
  const state = await getVisitor();
  if (state.kind === "unavailable") {
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
  if (state.kind === "out") {
    // The session ended (signed out elsewhere, deleted): stop asking.
    (await cookies()).delete(VISITOR_HINT_COOKIE);
    return NextResponse.json({ visitor: null }, { headers: NO_STORE });
  }
  const { name, picture, methods } = state.visitor;
  const visitor: VisitorView = { name, picture, methods };
  return NextResponse.json({ visitor }, { headers: NO_STORE });
}
