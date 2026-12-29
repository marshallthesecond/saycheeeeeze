// "Delete my account": the login, the saved galleries and the comments go.
// Bookings stay with the photographer, without the account, and so does a
// review left under a gallery: that belongs to the gallery's code.

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { VISITOR_HINT_COOKIE } from "@/src/lib/visitor/config";
import { deleteVisitor } from "@/src/lib/visitor/data";
import { visitorOr } from "@/src/lib/visitor/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const answer = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST() {
  const visitor = await visitorOr();
  if (typeof visitor === "string") return answer({ error: visitor }, visitor === "signed_out" ? 401 : 503);

  const done = await deleteVisitor(visitor.id);
  if (done !== "ok") return answer({ error: done }, done === "studio" ? 409 : 503);

  const jar = await cookies();
  for (const { name } of jar.getAll()) if (name.startsWith("sc-visitor")) jar.delete(name);
  jar.delete(VISITOR_HINT_COOKIE);
  return answer({ ok: true });
}
