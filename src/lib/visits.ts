// Counting visitors, the parts the browser and the server both read.
// The browser side is components/common/VisitCounter.tsx, the server side
// app/api/seen, the numbers themselves the Studio's Visitors page.
//
// No cookies and nothing about who anyone is: see the migration
// 20270102120000_site_visits.sql for what a row holds.
//
// Client-safe: no imports beyond the language list.

import { isLocale, type Locale } from "./i18n/config";

/** What is counted. The database refuses anything else. */
export const VISIT_KINDS = ["view", "telegram", "instagram", "share", "download", "samples", "day", "booked"] as const;
export type VisitKind = (typeof VISIT_KINDS)[number];

export function isVisitKind(v: unknown): v is VisitKind {
  return typeof v === "string" && (VISIT_KINDS as readonly string[]).includes(v);
}

export type VisitDevice = "phone" | "tablet" | "computer";

export const VISIT_ENDPOINT = "/api/seen";

/** On this browser the photographer signed in to the Studio: not counted. */
export const OWNER_COOKIE = "sc-me";

/** The pages worth counting, by their first part after the language. */
const SECTIONS = new Set(["", "about", "account", "albums", "book", "galleries", "privacy", "services"]);

/**
 * "/ru/albums/sara?p=3" as ("ru", "/albums/sara"). Null for anything that is
 * not one of the site's pages.
 *
 * A private gallery is only "/galleries": which one is the client's business,
 * and the Studio already says when a gallery was last opened.
 */
export function visitPath(pathname: unknown): { locale: Locale; path: string } | null {
  if (typeof pathname !== "string" || pathname.length > 300 || !pathname.startsWith("/")) return null;
  const [locale, section = "", name] = pathname.split("/").filter(Boolean);
  if (!locale || !isLocale(locale) || !SECTIONS.has(section)) return null;
  if (section === "") return { locale, path: "/" };
  if (section === "galleries") return { locale, path: "/galleries" };
  if ((section === "albums" || section === "services") && name) {
    return /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(name) ? { locale, path: `/${section}/${name}` } : null;
  }
  return { locale, path: `/${section}` };
}

/** Sites people come from, under one name each. Anything else goes by its address. */
const KNOWN: [RegExp, string][] = [
  [/(^|\.)instagram\.com$|^com\.instagram\./, "instagram"],
  [/(^|\.)(t\.me|telegram\.(org|me))$|^org\.telegram\./, "telegram"],
  [/(^|\.)google\.[a-z.]{2,6}$|^com\.google\.android\.(googlequicksearchbox|gm)$/, "google"],
  [/(^|\.)(yandex\.[a-z.]{2,6}|ya\.ru)$|^ru\.yandex\./, "yandex"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$|^com\.facebook\./, "facebook"],
  [/(^|\.)(whatsapp\.com|wa\.me)$|^com\.whatsapp/, "whatsapp"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(vk\.com|vk\.ru)$/, "vk"],
  [/(^|\.)(pinterest\.[a-z.]{2,6}|pin\.it)$/, "pinterest"],
  [/(^|\.)olx\.[a-z.]{2,6}$/, "olx"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "chatgpt"],
  [/(^|\.)claude\.ai$/, "claude"],
];

/** The address a page was opened from, as a name: "instagram", "olx", "afisha.uz". Null for none or this site. */
export function sourceOfReferrer(referrer: unknown, ownHost: string): string | null {
  if (typeof referrer !== "string" || !referrer || referrer.length > 2000) return null;
  let host: string;
  try {
    const url = new URL(referrer);
    // "android-app://org.telegram.messenger/": an app on Android.
    if (!/^(https?|android-app):$/.test(url.protocol)) return null;
    host = url.host.toLowerCase().replace(/:\d+$/, "");
  } catch {
    return null;
  }
  const bare = host.replace(/^www\./, "");
  if (!bare || bare === ownHost.toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "")) return null;
  for (const [pattern, name] of KNOWN) if (pattern.test(host)) return name;
  return /^[a-z0-9.-]{1,80}$/.test(bare) ? bare : null;
}

/** "?from=olx" on a link you put somewhere yourself. */
export function sourceOfLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const label = raw.trim().toLowerCase().replace(/\s+/g, "-");
  return /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,39}$/u.test(label) ? label : null;
}

/** An app's own browser says which app it is in, and often sends nothing else. */
export function sourceOfApp(userAgent: string): string | null {
  if (/\bInstagram\b/.test(userAgent)) return "instagram";
  if (/\bTelegram(-Android)?\b/i.test(userAgent)) return "telegram";
  if (/\bFBA[NV]\b|\bFB_IAB\b/.test(userAgent)) return "facebook";
  if (/\bTikTok\b|musical_ly|BytedanceWebview/i.test(userAgent)) return "tiktok";
  return null;
}

/** Search engines, link previews, monitors, scripts. Not people. */
export function isBot(userAgent: string): boolean {
  return (
    userAgent.length < 20 ||
    /bot\b|bot[/;)]|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pagespeed|monitor|uptime|curl|wget|python|node-fetch|axios|go-http|java\/|phantom|scrapy|vercel/i.test(userAgent)
  );
}

export function isVisitDevice(v: unknown): v is VisitDevice {
  return v === "phone" || v === "tablet" || v === "computer";
}
