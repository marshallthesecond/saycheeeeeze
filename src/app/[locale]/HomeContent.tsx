"use client";

// The Home page. Test branch `home-test` (2026-12-08): "Plan your shoot", after
// two build-a-box references Marshall sent, in the brand's pomegranate red.
// A visitor picks a session, then its length, sees what it comes to, and the
// booking form opens on both. No extras: he sells none.
//
// From 1280px, three columns:
//   left    the platform card and the Online Studio button (sticky)
//   middle  "Find your gallery" (FindGallery), the headline, the session
//           cards, the lengths of the chosen one, a row of albums
//   right   the summary (total and the next step) (sticky)
// A phone gets one column: Find your gallery, headline, sessions, lengths,
// summary, albums, platform card.
//
// 2026-12-26: the private-gallery card on the right is gone (Find your
// gallery does its job), and so are the summary's next free days.
//
// 2026-12-28: "Kind words", a row of clients' reviews, under the albums.
//
// 2026-12-15: the steps ("Step 1 of 3" and its line, top left; a row of three
// on a phone) are gone, at Marshall's request, and "Back up your photos" is
// new above the headline: a design test, nothing is uploaded (PhotoDrive.tsx).
//
// 2026-12-20: "Back up your photos" is put aside for now and "Find your
// gallery" takes its place. PhotoDrive.tsx and its words (home.drive.*) are
// kept; to show it again, put <PhotoDrive className="mt-2" /> back where
// <FindGallery> is (and its import).
//
// The session list that used to sit on the right (SessionsList) is gone from
// here: the session cards are the same list, with prices.
//
// Before this branch (dev, 2026-11-22): the platform card on the left, an
// empty middle, the private-gallery door and the session list on the right.

import { useCallback, useEffect, useRef, useState } from "react";
import StickyHeader from "@/src/components/common/StickyHeader";
import GalleryPickerSheet from "@/src/components/common/GalleryPickerSheet";
import PlatformCard from "@/src/components/home/PlatformCard";
import FindGallery from "@/src/components/home/FindGallery";
import {
  AlbumCards,
  LengthPicker,
  PlanSummary,
  SessionGrid,
  chosenParts,
  type PlanChoice,
} from "@/src/components/home/ShootPlanner";
import ReviewsRow from "@/src/components/reviews/ReviewsRow";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import type { AlbumData } from "@/src/lib/albums";
import type { ReviewView } from "@/src/lib/feedback-shared";
import type { GalleryListing } from "@/src/lib/client-galleries";
import type { PlanSession } from "@/src/lib/shoot-plan";

const STICKY =
  "xl:sticky xl:top-[calc(3.5rem+env(safe-area-inset-top))] xl:max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top))] xl:self-start xl:overflow-x-hidden xl:overflow-y-auto";

const NONE: PlanChoice = { slug: null, tierId: null };

export default function HomeContent({
  albums,
  galleries,
  sessions,
  reviews,
}: {
  albums: AlbumData[];
  galleries: GalleryListing[];
  sessions: PlanSession[];
  /** Clients' reviews: a row of them under the albums (2026-12-28). */
  reviews: ReviewView[];
}) {
  const { t, locale } = useT();
  const [privateOpen, setPrivateOpen] = useState(false);
  const closeSheet = useCallback(() => setPrivateOpen(false), []);

  const [choice, setChoice] = useState<PlanChoice>(NONE);
  const { session } = chosenParts(sessions, choice);

  // After a session is picked, bring its lengths into view if they opened
  // below the fold (a phone, mostly). Only for a pick, never on load.
  const scrollToLengths = useRef(false);

  // A session with one length has nothing to choose: take it.
  const chooseSession = useCallback(
    (slug: string | null) => {
      const s = sessions.find((x) => x.slug === slug);
      const tiers = s?.groups.flatMap((g) => g.tiers) ?? [];
      setChoice({ slug, tierId: tiers.length === 1 ? tiers[0].id : null });
      scrollToLengths.current = slug !== null;
    },
    [sessions],
  );
  const clear = useCallback(() => setChoice(NONE), []);

  useEffect(() => {
    if (!scrollToLengths.current) return;
    scrollToLengths.current = false;
    const el = document.getElementById("plan-length");
    if (!el) return;
    if (el.getBoundingClientRect().top > window.innerHeight - 120) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }, [choice.slug]);

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-clip">
      <StickyHeader title="saycheeeeeze" fadeOver={120} variant="wordmark" />
      <h1 className="sr-only">{`${t("profile.name")}, ${t("about.heroTitle")}`}</h1>

      {/* One grid, placed by hand from 1280px so the summary is rendered once:
          after the lengths on a phone, in the right column on a computer. */}
      <main
        className="mx-auto grid max-w-[1920px] grid-cols-1 gap-6 px-4 pb-32 xl:grid-cols-[240px_minmax(0,1fr)_300px] xl:grid-rows-[auto_1fr] xl:gap-x-6 xl:gap-y-8"
        style={{ paddingTop: "calc(3rem + env(safe-area-inset-top))" }}
      >
        <div className={`hidden xl:col-start-1 xl:row-span-2 xl:row-start-1 xl:flex xl:flex-col xl:gap-6 ${STICKY}`}>
          <PlatformCard />
        </div>

        <div className="flex min-w-0 flex-col gap-6 sm:gap-8 xl:col-start-2 xl:row-start-1">
          {/* 8px down, level with the side columns (they stick at 3.5rem). */}
          <FindGallery className="mt-2" galleries={galleries} onShowAll={() => setPrivateOpen(true)} />

          {/* Room above (2026-12-26): it starts a new part of the page. */}
          <header className="flex flex-col gap-2 pt-8 sm:pt-12">
            <p className="text-[13px] font-semibold text-accent-warm">{t("home.plan.kicker")}</p>
            <p className="text-[34px] font-extrabold uppercase leading-[0.95] tracking-[-0.02em] sm:text-5xl xl:text-[56px]">
              {t("home.plan.title")}
            </p>
            <p className="max-w-xl text-pretty font-accent text-[12.5px] font-light leading-relaxed text-muted-foreground sm:text-[13.5px]">
              {t("home.plan.subtitle")}
            </p>
          </header>

          <section aria-labelledby="plan-sessions-h" className="flex flex-col gap-3">
            <h2 id="plan-sessions-h" className="text-xl font-bold tracking-tight">
              {t("home.plan.step1")}
            </h2>
            <SessionGrid sessions={sessions} chosen={choice.slug} onChoose={chooseSession} />
          </section>

          {session && (
            <LengthPicker
              session={session}
              chosen={choice.tierId}
              onChoose={(tierId) => setChoice((c) => ({ ...c, tierId }))}
            />
          )}
        </div>

        <aside
          aria-label={t("home.plan.summaryTitle")}
          className={`flex flex-col gap-4 xl:col-start-3 xl:row-span-2 xl:row-start-1 ${STICKY}`}
        >
          <PlanSummary sessions={sessions} choice={choice} onClear={clear} />
        </aside>

        <div className="flex min-w-0 flex-col gap-6 xl:col-start-2 xl:row-start-2">
          <AlbumCards albums={albums} />
          <ReviewsRow reviews={reviews} />
          <PlatformCard className="xl:hidden" />
        </div>
      </main>

      <GalleryPickerSheet
        open={privateOpen}
        onClose={closeSheet}
        mode="private"
        galleries={galleries}
        albums={albums}
        locale={locale}
      />
    </div>
  );
}
