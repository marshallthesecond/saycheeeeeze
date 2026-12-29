// Signs this browser out of the site. The Studio's sign-in is another cookie
// and is not touched. Other devices stay signed in.

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { VISITOR_HINT_COOKIE } from "@/src/lib/visitor/config";
import { visitorSupabase } from "@/src/lib/visitor/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  // The cookie goes even when Supabase cannot be reached to end the session.
  await (await visitorSupabase()).auth.signOut({ scope: "local" }).catch(() => {});
  const jar = await cookies();
  for (const { name } of jar.getAll()) if (name.startsWith("sc-visitor")) jar.delete(name);
  jar.delete(VISITOR_HINT_COOKIE);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
