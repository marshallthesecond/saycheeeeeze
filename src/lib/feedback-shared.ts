// Reviews and comments: what the server and the browser both read.
//
// No server imports, no secrets: the forms, the lists and the Lightbox's panel
// run in the browser. The server side (the database, Telegram) is
// in feedback.ts; the tables in 20261228120000_reviews_and_comments.sql.
//
//   reviews   one per private client gallery, from whoever holds its passkey.
//             On the About page and on Home at once, when the client allows it.
//   comments  on portfolio albums, about one photo or the whole album, from
//             anyone signed in (2026-12-29). On the album page at once.

import type { AlbumPhoto } from "./albums";

/** The same limits the database checks. */
export const REVIEW_BODY_MAX = 1000;
export const REVIEW_NAME_MAX = 60;
export const COMMENT_BODY_MAX = 800;

/** Pinned reviews the Studio allows (the database refuses more). */
export const PINNED_MAX = 6;
/** Reviews in the row on Home. */
export const HOME_REVIEWS = 6;

/** A review as the site shows it. */
export interface ReviewView {
  id: string;
  rating: number;
  body: string;
  name: string;
  /** ISO time it was written. */
  date: string;
  reply: string | null;
  pinned: boolean;
  /** The photo the client chose to show with it, signed for the page. */
  photo: AlbumPhoto | null;
}

/** A gallery's own review, as its client sees it. */
export interface ClientReviewView {
  id: string;
  rating: number;
  body: string;
  name: string;
  photoId: string | null;
  /** false: the client kept it between them and the photographer. */
  shown: boolean;
  reply: string | null;
  date: string;
}

/** A comment as an album page shows it. */
export interface CommentView {
  id: string;
  /** Null: about the whole album. */
  photoId: string | null;
  name: string;
  body: string;
  reply: string | null;
  date: string;
  /** Written from the account signed in now. */
  mine: boolean;
}

/**
 * Links are refused in comments and names: the one thing every comment spammer
 * wants, and nothing a person saying something about a photograph needs. The
 * database refuses the same.
 */
const LINK = /(https?:\/\/|www\.|t\.me\/)/i;

export function hasLink(text: string): boolean {
  return LINK.test(text);
}

/** Runs of spaces become one, and more than one empty line becomes one. */
export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function tidyName(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Dates and numbers are written out here rather than through Intl, for the
// reason format-day.ts gives: Node and the visitor's browser ship different
// locale data (a browser without Uzbek prints "2026 M12"), and a date the
// server prints one way and the browser another is a hydration mismatch.

type Lang = "en" | "ru" | "uz";
const langOf = (locale: string): Lang => (locale === "ru" || locale === "uz" ? locale : "en");

const SHORT_MONTHS: Record<Lang, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  uz: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
};

const MONTHS: Record<Lang, readonly string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ru: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
  uz: ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"],
};

/** The day in Tashkent (UTC+5 all year), whatever clock reads it. */
function tashkent(iso: string): { y: number; m: number; d: number } | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const local = new Date(t + 5 * 3600_000);
  return { y: local.getUTCFullYear(), m: local.getUTCMonth(), d: local.getUTCDate() };
}

/**
 * "28 Dec" this year, "28 Dec 2025" before it ("28 дек", "28-dek"). For the
 * browser: comments are loaded after the page.
 */
export function shortDate(iso: string, locale: string, now = new Date()): string {
  const at = tashkent(iso);
  const today = tashkent(now.toISOString());
  if (!at || !today) return "";
  const lang = langOf(locale);
  const month = SHORT_MONTHS[lang][at.m];
  const day = lang === "uz" ? `${at.d}-${month}` : `${at.d} ${month}`;
  if (at.y === today.y) return day;
  return lang === "uz" ? `${day}, ${at.y}` : `${day} ${at.y}`;
}

/** "December 2026", "Декабрь 2026", "Dekabr, 2026": a review's date on the site. */
export function monthYear(iso: string, locale: string): string {
  const at = tashkent(iso);
  if (!at) return "";
  const lang = langOf(locale);
  return lang === "uz" ? `${MONTHS.uz[at.m]}, ${at.y}` : `${MONTHS[lang][at.m]} ${at.y}`;
}

/** 4.3, or 4,3 in Russian and Uzbek. */
export function formatRating(n: number, locale: string): string {
  const text = n.toFixed(1);
  return langOf(locale) === "en" ? text : text.replace(".", ",");
}

/** The average to one decimal, as the summary line prints it. */
export function averageRating(reviews: { rating: number }[]): number {
  if (reviews.length === 0) return 0;
  const sum = reviews.reduce((s, r) => s + r.rating, 0);
  return Math.round((sum / reviews.length) * 10) / 10;
}

/**
 * The row on Home: the pinned ones first, in the order the database gives
 * (newest first), then the newest of four or five stars, up to six. The About
 * page shows them all.
 */
export function homeReviews(reviews: ReviewView[]): ReviewView[] {
  const pinned = reviews.filter((r) => r.pinned);
  const rest = reviews.filter((r) => !r.pinned && r.rating >= 4);
  return [...pinned, ...rest].slice(0, HOME_REVIEWS);
}

/** "12 reviews", "12 отзывов", "12 ta fikr". */
export function reviewCount(n: number, locale: string): string {
  if (locale === "ru") {
    const tens = n % 100;
    const ones = n % 10;
    const word =
      tens >= 11 && tens <= 14 ? "отзывов" : ones === 1 ? "отзыв" : ones >= 2 && ones <= 4 ? "отзыва" : "отзывов";
    return `${n} ${word}`;
  }
  if (locale === "uz") return `${n} ta fikr`;
  return `${n} ${n === 1 ? "review" : "reviews"}`;
}
