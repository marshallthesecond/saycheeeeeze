"use client";

// "Kind words" on Home (2026-12-28): a row of reviews under the albums, the
// pinned ones first, then the newest of four or five stars (homeReviews in
// feedback-shared.ts), and a link to all of them on the About page. Scrolls
// sideways like the album row above it, with the same arrows from 640px.
// Not shown until there is a review.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { homeReviews, type ReviewView } from "@/src/lib/feedback-shared";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import ReviewCard from "./ReviewCard";
import { ReviewSummary } from "./ReviewsList";

export default function ReviewsRow({ reviews }: { reviews: ReviewView[] }) {
  const { t, locale } = useT();
  const row = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const shown = homeReviews(reviews);

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    setEnds({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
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
    <section aria-labelledby="home-reviews-h" className="flex flex-col gap-3 pb-6 sm:pb-8">
      <div className="flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="home-reviews-h" className="text-xl font-bold tracking-tight">
            {t("about.testimonials")}
          </h2>
          <ReviewSummary reviews={reviews} />
        </div>
        <div className="flex items-center gap-3">
          <Link
            href={`/${locale}/about#reviews`}
            className="whitespace-nowrap text-[13px] font-semibold text-accent-warm underline-offset-2 hover:underline"
          >
            {t("reviews.allReviews")}
          </Link>
          {!(ends.start && ends.end) && (
            <span className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                onClick={() => scroll(-1)}
                disabled={ends.start}
                aria-label={t("reviews.prev")}
                className="grid size-8 place-items-center rounded-md text-muted-foreground ring-1 ring-border transition hover:text-foreground disabled:opacity-30"
              >
                <ChevronLeft aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => scroll(1)}
                disabled={ends.end}
                aria-label={t("reviews.next")}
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
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto overscroll-x-contain px-4 py-px xl:-mx-1 xl:scroll-px-1 xl:px-1"
      >
        {shown.map((r) => (
          <li key={r.id} className="flex w-[264px] shrink-0 snap-start sm:w-[300px]">
            <ReviewCard review={r} clamp showReply={false} className="w-full rounded-lg bg-card p-3.5 ring-1 ring-border" />
          </li>
        ))}
      </ul>
    </section>
  );
}
