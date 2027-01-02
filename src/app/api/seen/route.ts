// Counts one page view or one thing done: POST /api/seen from VisitCounter.
//
//   { k: kind, p: pathname, d?: detail, r?: referrer, f?: "from" label, s?: device }
//
// Always answers 204: the page does not wait for it and there is nothing to
// tell. What is not counted: bots, the photographer's own browsers, other
// addresses than the live site (localhost, previews), and requests that do not
// come from the site's own pages.
//
// The address and the browser go into a one-way code together with today's
// date and the site's secret, and are then forgotten. Tomorrow the same person
// gets a different code.

import { createHmac } from "node:crypto";
import { after } from "next/server";
import { clientIp } from "@/src/lib/gallery-access";
import { isMissingFunction } from "@/src/lib/feedback";
import { SITE_URL } from "@/src/lib/site-url";
import { supabaseAdmin } from "@/src/lib/supabase";
import {
  OWNER_COOKIE,
  isBot,
  isVisitDevice,
  isVisitKind,
  sourceOfApp,
  sourceOfLabel,
  sourceOfReferrer,
  visitPath,
} from "@/src/lib/visits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** The live site: its own address, or whatever Vercel serves as production. */
function onLiveSite(host: string): boolean {
  if (process.env.VERCEL_ENV === "production") return true;
  return bare(host) === bare(new URL(SITE_URL).host);
}

/** Signed in to the Studio here, or has been: its cookie, or the mark its Visitors page leaves. */
function isOwner(cookies: string): boolean {
  return new RegExp(`(^|;\\s*)(sb-[^=;]*auth-token[^=;]*|${OWNER_COOKIE})=`).test(cookies);
}

function dayInTashkent(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
}

/** Vercel's guess at the place, "Tashkent" or percent-encoded. */
function cityOf(headers: Headers): string | null {
  const raw = headers.get("x-vercel-ip-city");
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim().slice(0, 80) || null;
  } catch {
    return null;
  }
}

let saidMissing = false;

export async function POST(request: Request) {
  const h = request.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const userAgent = h.get("user-agent") ?? "";
  if (!onLiveSite(host) || isBot(userAgent) || isOwner(h.get("cookie") ?? "")) return done();
  const site = h.get("sec-fetch-site");
  if (site && site !== "same-origin") return done();
  const origin = h.get("origin");
  if (origin && bare(new URL(origin).host) !== bare(host)) return done();

  const text = await request.text().catch(() => "");
  if (text.length > 4000) return done();
  let input: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") return done();
    input = parsed as Record<string, unknown>;
  } catch {
    return done();
  }

  const where = visitPath(input.p);
  if (!isVisitKind(input.k) || !where) return done();
  const kind = input.k;
  const secret = process.env.IP_HASH_SALT || process.env.GALLERY_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const visitor = createHmac("sha256", secret)
    .update(`visit|${dayInTashkent()}|${clientIp(h) ?? "unknown"}|${userAgent}`)
    .digest("hex")
    .slice(0, 32);
  const country = h.get("x-vercel-ip-country") ?? "";
  const detail = typeof input.d === "string" && /^[a-z-]{1,40}$/.test(input.d) ? input.d : null;

  after(async () => {
    const { error } = await supabaseAdmin().rpc("count_visit", {
      p_visitor: visitor,
      p_kind: kind,
      p_path: where.path,
      p_detail: detail,
      p_source:
        kind === "view"
          ? (sourceOfLabel(input.f) ?? sourceOfReferrer(input.r, host) ?? (input.e === 1 ? sourceOfApp(userAgent) : null))
          : null,
      p_locale: where.locale,
      p_device: isVisitDevice(input.s) ? input.s : "computer",
      p_country: /^[A-Z]{2}$/.test(country) ? country : null,
      p_city: cityOf(h),
    });
    if (!error) return;
    if (!isMissingFunction(error)) console.error(`[visits] ${error.message}`);
    else if (!saidMissing) {
      saidMissing = true;
      console.warn("[visits] Nothing is counted yet: run 20270102120000_site_visits.sql.");
    }
  });
  return done();
}
