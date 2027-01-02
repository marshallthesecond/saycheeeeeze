// Google or Telegram said yes (or no), Supabase passed it on, and the browser
// arrives here with a one-time code. The code becomes a session, the person
// gets their row, and whatever this browser was holding without an account
// goes on it: private galleries opened with a code, and bookings just made.
// Then back to the page they came from.
//
// Every address here has to be on Supabase's list of redirect URLs
// (Authentication, URL Configuration), or Supabase sends people to the site's
// root instead.

import { NextResponse, after, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { accessCookieName, unlockedSlugs } from "@/src/lib/gallery-access";
import { isLocale } from "@/src/lib/i18n/config";
import { linkBookingsToTelegram } from "@/src/lib/visitor/booking-updates";
import { BOOKING_CLAIM_COOKIE, readBookingClaim } from "@/src/lib/visitor/booking-claim";
import {
  VISITOR_FLOW_COOKIE,
  VISITOR_HINT_COOKIE,
  VISITOR_HINT_MAX_AGE,
  type SignInProblem,
} from "@/src/lib/visitor/config";
import { claimBookings, recordSignIn, saveGalleries } from "@/src/lib/visitor/data";
import { readFlow, withProblem } from "@/src/lib/visitor/flow";
import { identityFacts } from "@/src/lib/visitor/session";
import { visitorSupabase } from "@/src/lib/visitor/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Supabase's error codes, as the few things worth telling someone. */
function problemOf(error: string | null, code: string | null): SignInProblem {
  if (code === "identity_already_exists" || code === "email_exists") return "exists";
  if (code === "signup_disabled" || code === "provider_disabled") return "unavailable";
  // The provider's own "they pressed Cancel".
  if (error === "access_denied" && (!code || code === "access_denied" || code === "bad_oauth_callback")) return "cancelled";
  return "failed";
}

export async function GET(req: NextRequest) {
  const { searchParams, origin } = req.nextUrl;
  const jar = await cookies();
  const flow = readFlow(jar.get(VISITOR_FLOW_COOKIE)?.value);
  jar.delete(VISITOR_FLOW_COOKIE);

  const go = (path: string) => {
    const res = NextResponse.redirect(new URL(path, origin), 303);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  };
  const back = (problem: SignInProblem) => go(withProblem(flow.next, problem, flow.connect));

  const code = searchParams.get("code");
  if (!code) {
    const error = searchParams.get("error");
    const errorCode = searchParams.get("error_code");
    const problem = problemOf(error, errorCode);
    // Everything but a pressed Cancel. Supabase calls its own refusals
    // "access_denied" too, so the word alone does not tell them apart.
    if (error && problem !== "cancelled") {
      console.error(`[sign-in] ${error}: ${errorCode} ${searchParams.get("error_description")}`);
      if (errorCode === "signup_disabled") {
        console.error('[sign-in] Turn on "Allow new users to sign up" in Supabase: Authentication, Sign In / Providers.');
      }
    }
    return back(problem);
  }

  const supabase = await visitorSupabase();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    // Usually the same link opened twice, or in another browser than it began in.
    console.error(`[sign-in] exchange: ${error?.message ?? "no session"}`);
    return back("failed");
  }

  // The user with its identities, which is where Telegram's number and the names are.
  const asked = await supabase.auth.getUser();
  const user = asked.data.user ?? data.user;
  const facts = identityFacts(user);
  const first = flow.next.split("/")[1];
  const locale = isLocale(first) ? first : "ru";

  try {
    if (facts.methods.length === 0) throw new Error(`no known method on ${user.id}`);
    await recordSignIn(user, locale);
  } catch (e) {
    console.error(`[sign-in] ${e instanceof Error ? e.message : String(e)}`);
    await supabase.auth.signOut({ scope: "local" });
    return back("unavailable");
  }

  // What this browser held without an account.
  const saved = await saveGalleries(user.id, unlockedSlugs(jar.getAll()));
  // The account opens them from now on (see api/galleries/unlock).
  for (const slug of saved) jar.delete(accessCookieName(slug));

  const refs = readBookingClaim(jar.get(BOOKING_CLAIM_COOKIE)?.value);
  if (refs.length > 0) {
    await claimBookings(user.id, refs);
    jar.delete(BOOKING_CLAIM_COOKIE);
  }
  // The library keeps a key for every sign-in that was begun, finished or not.
  for (const { name } of jar.getAll()) if (/^sc-visitor-.*code-verifier$/.test(name)) jar.delete(name);

  if (facts.telegramId) {
    const chat = facts.telegramId;
    after(() => linkBookingsToTelegram(user.id, chat, locale));
  }

  jar.set(VISITOR_HINT_COOKIE, "1", {
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: VISITOR_HINT_MAX_AGE,
  });
  return go(flow.next);
}
