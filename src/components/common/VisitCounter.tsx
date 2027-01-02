"use client";

// Counts visits (Marshall, 2027-01-02): every page looked at, and the few
// things worth knowing about it. Renders nothing. In the [locale] layout, so
// every public page has it; the Studio does not.
//
//   the page                     on every address change, client-side too
//   a tap on a Telegram or an
//   Instagram link               caught here for every link on the site
//   everything else              countVisit("share", "telegram") where it happens
//
// Sent with sendBeacon, so leaving the page does not lose it and nothing waits
// for it. What is not counted is decided in api/seen.

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { VISIT_ENDPOINT, type VisitDevice, type VisitKind } from "@/src/lib/visits";

/** Where the visit came from goes with its first page only. */
let arrived = false;

function device(): VisitDevice {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  if (!coarse) return "computer";
  return Math.min(window.screen.width, window.screen.height) >= 600 ? "tablet" : "phone";
}

/** A browser driven by a program. The site's own tests set scCountRobots to be counted anyway. */
function driven(): boolean {
  return navigator.webdriver === true && !("scCountRobots" in window);
}

function send(body: Record<string, unknown>): void {
  if (driven()) return;
  const text = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.(VISIT_ENDPOINT, new Blob([text], { type: "application/json" }))) return;
  } catch {
    // Refused (a full queue, an old browser): the request below instead.
  }
  void fetch(VISIT_ENDPOINT, { method: "POST", body: text, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
}

/** Counts something done on the page that is open. Never throws, never waits. */
export function countVisit(kind: Exclude<VisitKind, "view">, detail?: string): void {
  if (typeof window === "undefined") return;
  send({ k: kind, p: window.location.pathname, s: device(), ...(detail ? { d: detail } : {}) });
}

function countPage(pathname: string): void {
  const body: Record<string, unknown> = { k: "view", p: pathname, s: device() };
  if (!arrived) {
    arrived = true;
    body.e = 1;
    if (document.referrer) body.r = document.referrer;
    // "?from=olx" on a link he put somewhere himself. Taken out of the address
    // once read, so it does not travel on with a link shared from here.
    const url = new URL(window.location.href);
    const from = url.searchParams.get("from") ?? url.searchParams.get("utm_source");
    if (from) {
      body.f = from;
      for (const key of [...url.searchParams.keys()]) if (key === "from" || key.startsWith("utm_")) url.searchParams.delete(key);
      window.history.replaceState(window.history.state, "", url.toString());
    }
  }
  send(body);
}

export default function VisitCounter() {
  const pathname = usePathname();

  useEffect(() => {
    // A page the browser renders ahead of a tap is not a visit until it shows.
    const doc = document as Document & { prerendering?: boolean };
    if (!doc.prerendering) {
      countPage(pathname);
      return;
    }
    const shown = () => countPage(pathname);
    document.addEventListener("prerenderingchange", shown, { once: true });
    return () => document.removeEventListener("prerenderingchange", shown);
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link) return;
      const host = link.hostname.replace(/^www\./, "");
      // Sharing counts itself, and a link that starts the bot is not a question to him.
      if (host === "t.me" && !link.pathname.startsWith("/share") && !link.search.includes("start=")) countVisit("telegram");
      else if (host === "instagram.com") countVisit("instagram");
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
