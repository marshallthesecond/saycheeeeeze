// Starts signing in: GET /api/account/sign-in?with=telegram|google&next=/en/…
// The button is a plain link here, so it works before any script has loaded.
//
//   &connect=1   signed in already: adds the other method to the same account.
//
// Supabase's own redirect to Google or Telegram is followed HERE, on the
// server, and the browser is sent straight to the provider. It saves a hop
// through supabase.co, and a provider that is not set up comes back to the
// page as a sentence instead of a page of JSON on another domain.

import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { visitorOr } from "@/src/lib/visitor/session";
import { visitorSupabase } from "@/src/lib/visitor/supabase";
import {
  PROVIDER_OF,
  VISITOR_FLOW_COOKIE,
  VISITOR_COOKIE_OPTIONS,
  isSignInMethod,
  safeNext,
  type SignInProblem,
} from "@/src/lib/visitor/config";
import { withProblem } from "@/src/lib/visitor/flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Long enough to find the phone and confirm in Telegram. */
const FLOW_SECONDS = 60 * 30;

/** Where Supabase sends the browser for this sign-in, or null when it refuses. */
async function providerUrl(authorizeUrl: string): Promise<string | null> {
  try {
    const res = await fetch(authorizeUrl, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.status >= 300 && res.status < 400) return res.headers.get("location");
    console.error(`[sign-in] Supabase refused: ${res.status} ${(await res.text()).slice(0, 300)}`);
    return null;
  } catch {
    // It did not answer in time. The browser can still go there itself.
    return authorizeUrl;
  }
}

export async function GET(req: NextRequest) {
  const { searchParams, origin } = req.nextUrl;
  const method = searchParams.get("with");
  const connect = searchParams.get("connect") === "1";
  const next = safeNext(searchParams.get("next"));
  const back = (problem: SignInProblem) => {
    const res = NextResponse.redirect(new URL(withProblem(next, problem, connect), origin), 303);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  };
  if (!isSignInMethod(method)) return back("failed");
  // Connecting is for someone signed in. If the session has lapsed meanwhile,
  // going on would quietly make a second account out of the other method: back
  // to the account page instead, which asks to sign in.
  const visitor = connect ? await visitorOr() : null;
  if (visitor === "failed") return back("unavailable");
  if (visitor === "signed_out") return NextResponse.redirect(new URL(next, origin), 303);
  const linking = visitor !== null;

  try {
    const supabase = await visitorSupabase();
    const options = { redirectTo: `${origin}/api/account/callback`, skipBrowserRedirect: true };
    const { data, error } = linking
      ? await supabase.auth.linkIdentity({ provider: PROVIDER_OF[method], options })
      : await supabase.auth.signInWithOAuth({ provider: PROVIDER_OF[method], options });
    if (error || !data?.url) {
      console.error(`[sign-in] ${method}: ${error?.message ?? "no address"}`);
      return back("unavailable");
    }
    // Connecting asks Supabase directly, so its answer is the provider's address already.
    const to = linking ? data.url : await providerUrl(data.url);
    if (!to) return back("unavailable");

    (await cookies()).set(VISITOR_FLOW_COOKIE, JSON.stringify({ next, connect: linking }), {
      ...VISITOR_COOKIE_OPTIONS,
      name: VISITOR_FLOW_COOKIE,
      maxAge: FLOW_SECONDS,
    });
    const res = NextResponse.redirect(to, 303);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (e) {
    console.error(`[sign-in] ${method}: ${e instanceof Error ? e.message : String(e)}`);
    return back("unavailable");
  }
}
