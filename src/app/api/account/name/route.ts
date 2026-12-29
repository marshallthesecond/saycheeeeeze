// The name shown beside someone's comments, theirs to change.

import { NextResponse } from "next/server";
import { hasLink, tidyName } from "@/src/lib/feedback-shared";
import { VISITOR_NAME_MAX } from "@/src/lib/visitor/config";
import { setVisitorName } from "@/src/lib/visitor/data";
import { visitorOr } from "@/src/lib/visitor/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const answer = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  const visitor = await visitorOr();
  if (typeof visitor === "string") return answer({ error: visitor }, visitor === "signed_out" ? 401 : 503);

  const input = (await request.json().catch(() => null)) as { name?: unknown } | null;
  const name = typeof input?.name === "string" ? tidyName(input.name) : "";
  if (name.length < 1 || name.length > VISITOR_NAME_MAX || hasLink(name)) return answer({ error: "name" }, 400);

  try {
    const stored = await setVisitorName(visitor.id, name);
    return stored === null ? answer({ error: "name" }, 400) : answer({ name: stored });
  } catch (e) {
    console.error(`[account] name: ${e instanceof Error ? e.message : String(e)}`);
    return answer({ error: "failed" }, 503);
  }
}
