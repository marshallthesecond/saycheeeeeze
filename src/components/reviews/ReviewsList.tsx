"use client";

// "Kind words" on the About page (2026-12-28): the reviews clients left
// under their galleries, pinned first, then newest. Three at first, the rest a
// tap away. Shown only when there is at least one.
//
// Laid out like booking beside it: on a phone the title sits above the card,
// from 768px the section is the card.

import { useState } from "react";
import { Star } from "lucide-react";
import { CARD, PHONE_SECTION_TITLE } from "@/src/components/profile/RailCards";
import type { AlbumPhoto } from "@/src/lib/albums";
import { averageRating, formatRating, reviewCount, type ReviewView } from "@/src/lib/feedback-shared";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import ReviewCard from "./ReviewCard";

const FIRST = 3;

export function ReviewSummary({ reviews }: { reviews: ReviewView[] }) {
  const { locale } = useT();
  const average = formatRating(averageRating(reviews), locale);
  return (
    <p className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-muted-foreground">
      <Star aria-hidden className="size-3.5 fill-current text-accent-warm" strokeWidth={0} />
      <span>
        <span className="font-semibold text-foreground">{average}</span>, {reviewCount(reviews.length, locale)}
      </span>
    </p>
  );
}

export default function ReviewsList({
  reviews,
  onOpenPhoto,
  className = "",
}: {
  reviews: ReviewView[];
  onOpenPhoto: (photo: AlbumPhoto) => void;
  className?: string;
}) {
  const { t } = useT();
  const [all, setAll] = useState(false);
  if (reviews.length === 0) return null;
  const shown = all ? reviews : reviews.slice(0, FIRST);

  return (
    <section
      id="reviews"
      aria-labelledby="words-h"
      className={`flex scroll-mt-20 flex-col gap-3 md:gap-3.5 md:rounded-2xl md:bg-card md:p-4 ${className}`}
    >
      <div className="flex flex-col gap-1">
        <h2 id="words-h" className={`${PHONE_SECTION_TITLE} md:text-lg`}>
          {t("about.testimonials")}
        </h2>
        <ReviewSummary reviews={reviews} />
      </div>
      <div className={`${CARD} md:contents`}>
        <ul className="flex flex-col divide-y divide-border">
          {shown.map((r) => (
            <li key={r.id} className="py-4 first:pt-0 last:pb-0">
              <ReviewCard review={r} onOpenPhoto={onOpenPhoto} />
            </li>
          ))}
        </ul>
        {reviews.length > FIRST && (
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            aria-expanded={all}
            className="btn-glass mt-4 h-9 w-full whitespace-nowrap px-3 text-[13px] font-semibold md:mt-0"
          >
            {all ? t("reviews.showFewer") : t("reviews.showAll", { n: reviews.length })}
          </button>
        )}
      </div>
    </section>
  );
}
