"use client";

// One review as the site shows it: the stars, the words, who and when, the
// photo they chose to show with it, and the photographer's reply. The About
// page lists them, Home has a row of them, and a client sees their own in
// their gallery.

import { Star } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import type { AlbumPhoto } from "@/src/lib/albums";
import { monthYear } from "@/src/lib/feedback-shared";
import { useT } from "@/src/lib/i18n/LanguageProvider";

export function Stars({ rating, className = "size-3.5" }: { rating: number; className?: string }) {
  const { t } = useT();
  return (
    <span role="img" aria-label={t("reviews.starsLabel", { n: rating })} className="inline-flex gap-0.5 text-accent-warm">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={`${className} ${n <= rating ? "fill-current" : "text-foreground/20"}`}
          strokeWidth={n <= rating ? 0 : 1.75}
        />
      ))}
    </span>
  );
}

export interface ReviewCardData {
  rating: number;
  body: string;
  name: string;
  date: string;
  reply: string | null;
  photo: AlbumPhoto | null;
}

export default function ReviewCard({
  review,
  onOpenPhoto,
  clamp = false,
  showReply = true,
  className = "",
}: {
  review: ReviewCardData;
  /** Opens the photo full-screen. Omitted: the photo is not a button. */
  onOpenPhoto?: (photo: AlbumPhoto) => void;
  /** Home's row: the words cut after six lines. */
  clamp?: boolean;
  /** Home's row leaves the reply for the About page, so the cards stay short. */
  showReply?: boolean;
  className?: string;
}) {
  const { t, locale } = useT();
  const photo = review.photo;
  const frame = photo ? (
    <PhotoFrame
      ladder={photo.ladder}
      src={photo.src}
      thumbhash={photo.thumbhash}
      alt={t("reviews.photoAlt", { name: review.name })}
      sizes="44px"
      className="size-11 shrink-0 rounded-md"
    />
  ) : null;

  return (
    <figure className={`flex flex-col gap-2 ${className}`}>
      <Stars rating={review.rating} />
      <blockquote
        className={`whitespace-pre-line text-[13.5px] leading-relaxed [overflow-wrap:anywhere] ${clamp ? "line-clamp-6" : ""}`}
      >
        {review.body}
      </blockquote>
      <figcaption className="mt-auto flex items-center gap-2.5 pt-1">
        {frame &&
          (onOpenPhoto && photo ? (
            <button
              type="button"
              onClick={() => onOpenPhoto(photo)}
              aria-label={t("reviews.openPhoto", { name: review.name })}
              className="shrink-0 rounded-md transition hover:opacity-85 active:scale-95"
            >
              {frame}
            </button>
          ) : (
            frame
          ))}
        <span className="flex min-w-0 flex-col text-[12px] leading-snug">
          <span className="font-semibold text-foreground [overflow-wrap:anywhere]">{review.name}</span>
          <span className="text-muted-foreground">{monthYear(review.date, locale)}</span>
        </span>
      </figcaption>
      {showReply && review.reply && (
        <div className="mt-1 border-l-2 border-accent-warm/50 pl-3">
          <p className="text-[12px] font-semibold">{t("profile.name")}</p>
          <p className="whitespace-pre-line text-[12.5px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            {review.reply}
          </p>
        </div>
      )}
    </figure>
  );
}
