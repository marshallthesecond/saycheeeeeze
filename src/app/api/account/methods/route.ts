// Disconnects Google or Telegram from an account. The last one cannot go:
// there would be no way back in. Connecting is sign-in/route.ts with &connect=1.

import { NextResponse } from "next/server";
import { isSignInMethod, methodOf } from "@/src/lib/visitor/config";
import { recordSignIn } from "@/src/lib/visitor/data";
import { visitorOr } from "@/src/lib/visitor/session";
import { visitorSupabase } from "@/src/lib/visitor/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const answer = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function DELETE(request: Request) {
  const visitor = await visitorOr();
  if (typeof visitor === "string") return answer({ error: visitor }, visitor === "signed_out" ? 401 : 503);

  const input = (await request.json().catch(() => null)) as { method?: unknown; locale?: unknown } | null;
  const method = input?.method;
  if (!isSignInMethod(method)) return answer({ error: "failed" }, 400);

  const supabase = await visitorSupabase();
  const { data, error } = await supabase.auth.getUserIdentities();
  if (error || !data) return answer({ error: "failed" }, 503);
  const identity = data.identities.find((i) => methodOf(i.provider) === method);
  if (!identity) return answer({ ok: true });
  // Google and Telegram only: a Studio member's password is not a way in here.
  if (data.identities.filter((i) => methodOf(i.provider)).length < 2) return answer({ error: "last" }, 409);

  const gone = await supabase.auth.unlinkIdentity(identity);
  if (gone.error) {
    console.error(`[account] disconnect ${method}: ${gone.error.message}`);
    return answer({ error: "failed" }, 503);
  }
  const { data: after } = await supabase.auth.getUser();
  if (after.user) {
    await recordSignIn(after.user, typeof input?.locale === "string" ? input.locale : "ru").catch((e) =>
      console.error(`[account] ${e instanceof Error ? e.message : String(e)}`),
    );
  }
  return answer({ ok: true });
}
