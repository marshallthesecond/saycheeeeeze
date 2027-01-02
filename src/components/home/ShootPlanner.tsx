"use client";

// Home's "Plan your shoot" (test, 2026-12-08), after Marshall's two references:
// a grid of product cards that are picked with a tick and a summary with the
// total and the next step. In the brand's pomegranate red; no extras (he sells
// none). The references' steps with a progress line were here too until
// 2026-12-15, when he asked for them to go.
//
//   1 Choose a session   the session cards (SessionGrid)
//   2 Choose the length  its lengths, under the cards (LengthPicker)
//   3 Date and details   the booking form, opened on both (PlanSummary's link)
//
// The pieces are separate so HomeContent can put them in its three columns;
// the choice itself (PlanChoice) lives in HomeContent.
//
// Labels stay in normal case, not the references' small capitals: Marshall's
// rule for this site.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, CalendarDays, Camera, Check, ChevronLeft, ChevronRight, MessageCircle, Plus, X } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import SessionCardArt from "@/src/components/home/SessionCardArt";
import { CARD } from "@/src/components/profile/RailCards";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { PROFILE } from "@/src/lib/profile";
import type { AlbumData } from "@/src/lib/albums";
import type { PlanSession, PlanTier } from "@/src/lib/shoot-plan";

export interface PlanChoice {
  slug: string | null;
  tierId: string | null;
}

export function chosenParts(sessions: PlanSession[], choice: PlanChoice) {
  const session = sessions.find((s) => s.slug === choice.slug) ?? null;
  const tier = session?.groups.flatMap((g) => g.tiers).find((t) => t.id === choice.tierId) ?? null;
  const group = session && tier ? session.groups.find((g) => g.tiers.includes(tier)) : null;
  return { session, tier, group };
}

/** The booking form, opened on what was chosen. */
export function bookingHref(locale: string, choice: PlanChoice): string {
  if (!choice.slug) return `/${locale}/book`;
  return (
    `/${locale}/book?service=${encodeURIComponent(choice.slug)}` +
    (choice.tierId ? `&package=${encodeURIComponent(choice.tierId)}` : "")
  );
}

/** "Graduation" where the dictionary has a short name, the service's title otherwise (as SessionsList). */
function useSessionName() {
  const { t } = useT();
  return (s: PlanSession) => {
    const key = `profile.sessionNames.${s.slug}`;
    const short = t(key);
    return short === key ? s.title : short;
  };
}

// ---------------------------------------------------------------------------
// Step 1: the session cards
// ---------------------------------------------------------------------------

export function SessionGrid({
  sessions,
  chosen,
  onChoose,
}: {
  sessions: PlanSession[];
  chosen: string | null;
  onChoose: (slug: string | null) => void;
}) {
  const { t } = useT();
  const nameOf = useSessionName();
  // 2026-12-26: on a phone the cards are smaller (square pictures, no
  // category line) with more room between them; each card's picture is the
  // style set in the Studio (SessionCardArt).
  return (
    <ul aria-label={t("home.sessions")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {sessions.map((s, i) => {
        const on = s.slug === chosen;
        const cover = s.photo ? { ladder: s.photo.ladder, src: s.photo.src, thumbhash: s.photo.thumbhash, position: s.photoPosition } : null;
        const photos = cover ? [cover, ...(s.card?.extras ?? []).map((p) => ({ ladder: p.ladder, src: p.src, thumbhash: p.thumbhash }))] : [];
        return (
          <li key={s.slug}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onChoose(on ? null : s.slug)}
              data-card={s.card?.style ?? "photo"}
              className={`group relative flex h-full w-full flex-col overflow-hidden rounded-lg bg-card p-1.5 sm:rounded-xl text-left transition active:scale-[0.99] ${
                on ? "ring-2 ring-primary shadow-[0_0_0_4px_oklch(0.58_0.16_12/0.18)]" : "ring-1 ring-border hover:ring-foreground/25"
              }`}
            >
              <SessionCardArt
                style={s.card?.style ?? "photo"}
                color={s.card?.color ?? "pomegranate"}
                name={nameOf(s)}
                photos={photos}
                sizes="(min-width: 1280px) calc((100vw - 640px) / 4), (min-width: 1024px) 24vw, 46vw"
                priority={i < 2}
                className="aspect-square w-full rounded-md sm:rounded-lg lg:aspect-[4/5] 2xl:aspect-square"
              />
              {!s.photo && (
                <Camera aria-hidden className="absolute left-1/2 top-[calc(0.375rem+40%)] size-8 -translate-x-1/2 -translate-y-1/2 text-muted-foreground/60" strokeWidth={1.5} />
              )}
              {/* The tick when chosen, a plus when not: the references' corner. */}
              <span
                aria-hidden
                className={`absolute right-3 top-3 z-10 grid size-7 place-items-center rounded-full transition ${
                  on
                    ? "bg-primary text-primary-foreground"
                    : "bg-black/45 text-white ring-1 ring-white/30 backdrop-blur-sm group-hover:bg-black/60"
                }`}
              >
                {on ? <Check className="size-4" strokeWidth={3} /> : <Plus className="size-4" />}
              </span>
              <span className="flex flex-1 flex-col gap-0.5 px-1.5 pb-1 pt-2 sm:pb-1.5 sm:pt-2.5">
                <span className="text-[14px] font-semibold leading-snug sm:text-[15px]">{nameOf(s)}</span>
                {s.fromPrice && (
                  <span className={`mt-auto text-[12.5px] font-semibold sm:text-[13px] ${on ? "text-accent-warm" : "text-muted-foreground"}`}>
                    {t("home.fromPrice", { price: s.fromPrice })}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Step 2: the lengths of the chosen session
// ---------------------------------------------------------------------------

export function LengthPicker({
  session,
  chosen,
  onChoose,
}: {
  session: PlanSession;
  chosen: string | null;
  onChoose: (tierId: string) => void;
}) {
  const { t, locale } = useT();
  const nameOf = useSessionName();
  return (
    <section aria-labelledby="plan-length-h" className="flex scroll-mt-24 flex-col gap-3" id="plan-length">
      <div className="flex flex-col gap-1.5">
        <h3 id="plan-length-h" className="text-lg font-bold tracking-tight">
          {t("home.plan.lengthTitle", { name: nameOf(session) })}
        </h3>
        <p className="max-w-2xl text-pretty font-accent text-[12px] font-light leading-relaxed text-muted-foreground sm:text-[12.5px]">{session.tagline}</p>
        {/* Its own page, for the photos and the details (2027-01-02). */}
        <Link
          href={`/${locale}/services/${session.slug}`}
          className="group -my-1 inline-flex items-center gap-1 self-start whitespace-nowrap py-1 text-[13px] font-semibold text-accent-warm underline-offset-4 hover:underline"
        >
          {t("home.plan.aboutSession")}
          <ArrowUpRight aria-hidden className="size-3.5 transition-transform group-hover:-translate-y-px group-hover:translate-x-px" strokeWidth={2.5} />
        </Link>
      </div>
      {session.groups.map((g, gi) => (
        <div key={g.title ?? gi} className="flex flex-col gap-2">
          {g.title && <p className="text-[13px] font-semibold text-muted-foreground">{g.title}</p>}
          <div role="radiogroup" aria-label={g.title ?? t("home.plan.step2")} className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            {g.tiers.map((tier) => (
              <TierCard key={tier.id} tier={tier} on={tier.id === chosen} onChoose={() => onChoose(tier.id)} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/** "Delivery in 5 days" after a comma: "25–40 photos, delivery in 5 days". */
function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function TierCard({ tier, on, onChoose }: { tier: PlanTier; on: boolean; onChoose: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onChoose}
      className={`flex items-start gap-2.5 rounded-lg bg-card px-3 py-2 text-left transition active:scale-[0.99] sm:rounded-xl ${
        on ? "ring-2 ring-primary" : "ring-1 ring-border hover:ring-foreground/25"
      }`}
    >
      <span
        aria-hidden
        className={`mt-px grid size-[18px] shrink-0 place-items-center rounded-full ${
          on ? "bg-primary text-primary-foreground" : "ring-1 ring-foreground/30"
        }`}
      >
        {on && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start justify-between gap-3">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[14px] font-semibold leading-5">{tier.name ?? tier.duration}</span>
            {tier.highlight && (
              <span className="whitespace-nowrap rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-accent-warm">
                {t("service.mostPopular")}
              </span>
            )}
          </span>
          <span className={`shrink-0 whitespace-nowrap text-[13.5px] font-bold leading-5 ${on ? "text-accent-warm" : "text-foreground"}`}>{tier.price}</span>
        </span>
        <span data-details className="text-[12px] leading-[1.35] text-muted-foreground">
          {[tier.name ? tier.duration : null, tier.note, tier.photos, lowerFirst(tier.delivery)].filter(Boolean).join(", ")}
        </span>
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// The summary: what was chosen, the total, the next step. The next free days
// and the "nothing is paid on the site" line were here until 2026-12-26.
// ---------------------------------------------------------------------------

export function PlanSummary({
  sessions,
  choice,
  onClear,
  className = "",
}: {
  sessions: PlanSession[];
  choice: PlanChoice;
  onClear: () => void;
  className?: string;
}) {
  const { t, locale } = useT();
  const nameOf = useSessionName();
  const { session, tier, group } = chosenParts(sessions, choice);
  const href = bookingHref(locale, choice);

  return (
    <section aria-labelledby="plan-summary-h" className={`${CARD} flex flex-col gap-4 ring-1 ring-border ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="plan-summary-h" className="text-lg font-bold tracking-tight">
          {t("home.plan.summaryTitle")}
        </h2>
        {session && (
          <button type="button" onClick={onClear} className="text-[12px] font-semibold text-accent-warm underline-offset-2 hover:underline">
            {t("home.plan.clear")}
          </button>
        )}
      </div>

      {session ? (
        <div className="flex items-center gap-3">
          <PhotoFrame
            ladder={session.photo?.ladder}
            src={session.photo?.src}
            thumbhash={session.photo?.thumbhash}
            position={session.photoPosition}
            alt=""
            sizes="44px"
            className="size-11 shrink-0 rounded-lg"
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold leading-snug">{nameOf(session)}</span>
            <span className="text-[12px] text-muted-foreground">
              {tier ? [group?.title, tier.name ?? tier.duration].filter(Boolean).join(", ") : t("home.plan.pickLength")}
            </span>
          </span>
          <button
            type="button"
            onClick={onClear}
            aria-label={t("home.plan.remove", { name: nameOf(session) })}
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground ring-1 ring-border transition hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : (
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t("home.plan.summaryEmpty")}</p>
      )}

      {tier && (
        <ul className="flex flex-col gap-1.5 border-t border-border pt-3 text-[13px]">
          {[tier.duration, tier.photos, tier.delivery].map((line) => (
            <li key={line} className="flex items-center gap-2">
              <Check aria-hidden className="size-3.5 shrink-0 text-accent-warm" strokeWidth={3} />
              {line}
            </li>
          ))}
        </ul>
      )}

      {session && (
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
          <span className="text-[15px] font-semibold">{t("home.plan.total")}</span>
          <span className={`whitespace-nowrap text-2xl font-bold tracking-tight ${tier ? "text-accent-warm" : "text-muted-foreground"}`}>
            {tier ? tier.price : session.fromPrice ? t("home.fromPrice", { price: session.fromPrice }) : null}
          </span>
        </div>
      )}

      {/* Never disabled: with nothing chosen it is the booking form as it is. */}
      <Link
        href={href}
        className="btn-glass-primary flex h-11 items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold"
      >
        <CalendarDays aria-hidden className="size-4" />
        {t("home.plan.next")}
      </Link>

      <a
        href={PROFILE.telegram}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 rounded-lg py-2 text-[13px] font-semibold text-foreground ring-1 ring-border transition hover:bg-foreground/6"
      >
        <MessageCircle aria-hidden className="size-4" />
        {t("home.plan.help")}
      </a>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Albums: one row of small cards that scrolls sideways (2026-12-26: they took
// too much room as a grid). Arrows beside the title from 640px, where a
// mouse can't swipe; a phone swipes, the row running to the screen's edges.
// ---------------------------------------------------------------------------

export function AlbumCards({ albums, limit = 12 }: { albums: AlbumData[]; limit?: number }) {
  const { t, locale } = useT();
  const row = useRef<HTMLUListElement>(null);
  // Which ends are reached, for the arrows. Set by the row itself (on scroll
  // and when it is measured), never during render.
  const [ends, setEnds] = useState({ start: true, end: true });
  const shown = albums.slice(0, limit);

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    setEnds({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    // Calls measure once when it starts watching, and again on every resize.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, shown.length]);

  const scroll = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
  };

  if (shown.length === 0) return null;
  return (
    <section aria-labelledby="plan-albums-h" className="flex flex-col gap-3 py-6 sm:py-8">
      <div className="flex items-center justify-between gap-3">
        <h2 id="plan-albums-h" className="text-xl font-bold tracking-tight">
          {t("home.plan.albumsTitle")}
        </h2>
        <div className="flex items-center gap-3">
          <Link href={`/${locale}/about#portfolio`} className="whitespace-nowrap text-[13px] font-semibold text-accent-warm underline-offset-2 hover:underline">
            {t("home.viewPortfolio")}
          </Link>
          {!(ends.start && ends.end) && (
            <span className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                onClick={() => scroll(-1)}
                disabled={ends.start}
                aria-label={t("home.plan.albumsPrev")}
                className="grid size-8 place-items-center rounded-md text-muted-foreground ring-1 ring-border transition hover:text-foreground disabled:opacity-30"
              >
                <ChevronLeft aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => scroll(1)}
                disabled={ends.end}
                aria-label={t("home.plan.albumsNext")}
                className="grid size-8 place-items-center rounded-md text-muted-foreground ring-1 ring-border transition hover:text-foreground disabled:opacity-30"
              >
                <ChevronRight aria-hidden className="size-4" />
              </button>
            </span>
          )}
        </div>
      </div>
      <ul
        ref={row}
        onScroll={measure}
        // A pixel of room top and bottom (4px at the ends on a computer) so
        // the scrolling box doesn't cut the cards' outlines.
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto overscroll-x-contain px-4 py-px xl:-mx-1 xl:scroll-px-1 xl:px-1"
      >
        {shown.map((a) => (
          <li key={a.slug} className="w-[132px] shrink-0 snap-start sm:w-[150px]">
            <Link
              href={`/${locale}/albums/${a.slug}`}
              className="flex h-full flex-col overflow-hidden rounded-lg bg-card p-1 ring-1 ring-border transition hover:ring-foreground/25 active:scale-[0.99]"
            >
              <PhotoFrame
                ladder={a.coverLadder}
                src={a.cover}
                thumbhash={a.coverThumbhash}
                alt=""
                sizes="150px"
                className="aspect-square w-full rounded-md"
              />
              <span className="flex flex-col gap-0.5 px-1 pb-1 pt-2">
                <span className="text-[13px] font-semibold leading-snug">{a.title}</span>
                <span className="text-[11.5px] text-muted-foreground">
                  {[a.date || a.year, t("home.shelfPhotos", { n: a.photoCount })].filter(Boolean).join(", ")}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
