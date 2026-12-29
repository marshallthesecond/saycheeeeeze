// Visitor accounts, the parts the proxy, the server and the browser all read.
// Nothing here may import "server-only" or anything that does.
//
// Marshall, 2026-12-29: Google and Telegram for now; phone numbers come later.
//
// A visitor's session is Supabase Auth's, in a cookie of its OWN. The Studio
// keeps its session in another one, so signing in to the site never touches
// the Studio's sign-in on the same computer, and signing out of one leaves the
// other alone. A visitor's login also gets into nothing in the Studio: that
// takes a row in account_members (requireStudio, and every studio_* function).

import { isLocale } from "@/src/lib/i18n/config";

export const VISITOR_COOKIE = "sc-visitor";
/** "1" while someone is signed in. Readable by the page, unlike the session: it only says whether to ask who. */
export const VISITOR_HINT_COOKIE = "sc-in";
/** Where a sign-in in progress goes back to. Read once by the callback. */
export const VISITOR_FLOW_COOKIE = "sc-flow";

/** As the Studio's (STUDIO_COOKIE_OPTIONS), under another name. */
export const VISITOR_COOKIE_OPTIONS = {
  name: VISITOR_COOKIE,
  path: "/",
  sameSite: "lax" as const,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
};

/** Browsers keep a cookie 400 days at most. */
export const VISITOR_HINT_MAX_AGE = 60 * 60 * 24 * 400;

export type SignInMethod = "telegram" | "google";
/** In the order they are offered. */
export const SIGN_IN_METHODS: readonly SignInMethod[] = ["telegram", "google"];

/** Supabase's names for them. Telegram is a custom provider (scripts/setup-telegram-sign-in.mjs). */
export const PROVIDER_OF = { telegram: "custom:telegram", google: "google" } as const;

export function isSignInMethod(value: unknown): value is SignInMethod {
  return value === "telegram" || value === "google";
}

export function methodOf(provider: string | undefined): SignInMethod | null {
  if (provider === PROVIDER_OF.telegram) return "telegram";
  return provider === "google" ? "google" : null;
}

export const VISITOR_NAME_MAX = 40;

/** Is there a visitor session in these cookies? A long one is stored in pieces (sc-visitor.0, .1). */
export function hasVisitorCookie(names: Iterable<string>): boolean {
  for (const name of names) {
    if (name === VISITOR_COOKIE || name.startsWith(`${VISITOR_COOKIE}.`)) return true;
  }
  return false;
}

/**
 * The pages whose server side reads the visitor's session, so the proxy must
 * refresh it before they render: /xx/account and /xx/galleries/<slug>.
 */
export function readsVisitorSession(pathname: string): boolean {
  const [locale, section] = pathname.split("/").filter(Boolean);
  return Boolean(locale && isLocale(locale) && (section === "account" || section === "galleries"));
}

/**
 * Where to go after signing in: a path on this site, or the fallback. Refuses
 * anything a browser could read as another site ("//evil", "/\evil", a full
 * address) and the API.
 */
export function safeNext(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string" || raw.length > 500 || !raw.startsWith("/")) return fallback;
  try {
    const base = "https://site.invalid";
    const url = new URL(raw, base);
    if (url.origin !== base || /[\\\u0000-\u001f]/.test(raw) || raw.startsWith("//")) return fallback;
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/studio")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** The link that starts signing in (a plain page load, never a client-side one). */
export function signInHref(method: SignInMethod, next: string): string {
  return `/api/account/sign-in?with=${method}&next=${encodeURIComponent(next)}`;
}

/** What GET /api/account/me answers. */
export interface VisitorView {
  name: string;
  /** Their picture at Google or Telegram: only ever shown to themselves. */
  picture: string | null;
  methods: SignInMethod[];
}

/** Why a sign-in did not go through: `?signin=<this>` on the page it returns to. */
export type SignInProblem = "cancelled" | "unavailable" | "failed" | "exists";
export const SIGN_IN_PROBLEMS: readonly SignInProblem[] = ["cancelled", "unavailable", "failed", "exists"];
