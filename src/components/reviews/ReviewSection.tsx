"use client";

// "Leave a review", under the photos of a private client gallery (Marshall,
// 2026-12-28). Whoever holds the gallery's passkey writes it: stars, a few
// words, a name, and if they like, one photo from the gallery to show with it.
// On the About page and Home at once, unless they keep it between the two of
// them. One review per gallery, which they can change or take back later.
//
// After sending: a thank-you, the review as the site shows it, and a link to
// post the same words on Google (NEXT_PUBLIC_GOOGLE_REVIEW_URL), which copies
// them first so there is nothing to retype.
//
// Writes go to /api/galleries/<slug>/review, which checks the passkey cookie.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ImagePlus, Lock, Star, X } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import type { AlbumPhoto } from "@/src/lib/albums";
import {
  REVIEW_BODY_MAX,
  REVIEW_NAME_MAX,
  tidyName,
  tidyText,
  type ClientReviewView,
} from "@/src/lib/feedback-shared";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { PROFILE } from "@/src/lib/profile";
import ReviewCard from "./ReviewCard";

type Mode = "form" | "thanks" | "view";

const INPUT =
  "w-full rounded-md bg-background px-3 text-base ring-1 ring-input placeholder:text-[13px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 aria-[invalid=true]:ring-destructive sm:text-sm";

/** Errors the route answers with, and the field each belongs to. */
const FIELD: Record<string, "rating" | "body" | "name" | "photo" | null> = {
  rating: "rating",
  body: "body",
  name: "name",
  photo_not_found: "photo",
};

export default function ReviewSection({
  slug,
  photos,
  initial,
}: {
  slug: string;
  /** The gallery's photos, to choose one from and to show the chosen one. */
  photos: AlbumPhoto[];
  initial: ClientReviewView | null;
}) {
  const { t, locale } = useT();
  const id = useId();
  const [review, setReview] = useState<ClientReviewView | null>(initial);
  const [mode, setMode] = useState<Mode>(initial ? "view" : "form");

  // The form, filled from the review when changing it.
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(initial?.body ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [photoId, setPhotoId] = useState<string | null>(initial?.photoId ?? null);
  const [keepPrivate, setKeepPrivate] = useState(initial ? !initial.shown : false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const top = useRef<HTMLElement>(null);

  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const chosen = photoId ? (byId.get(photoId) ?? null) : null;

  const errorText = (code: string) => {
    const key = `reviews.errors.${code}`;
    const value = t(key);
    return value === key ? t("reviews.errors.failed") : value;
  };

  const startEdit = () => {
    if (review) {
      setRating(review.rating);
      setBody(review.body);
      setName(review.name);
      setPhotoId(review.photoId);
      setKeepPrivate(!review.shown);
    }
    setError(null);
    setConfirmDelete(false);
    setMode("form");
  };

  const scrollToTop = () => {
    const el = top.current;
    if (!el || el.getBoundingClientRect().top >= 0) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    // The same checks the route makes, said where they happen.
    if (rating < 1) return setError("rating");
    if (tidyText(body).length < 1) return setError("body");
    if (tidyName(name).length < 1) return setError("name");

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/galleries/${encodeURIComponent(slug)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ rating, body, name, photoId, shown: !keepPrivate, locale }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.review) {
        setError(typeof data.error === "string" ? data.error : "failed");
        return;
      }
      const wasNew = review === null;
      setReview(data.review as ClientReviewView);
      setMode(wasNew ? "thanks" : "view");
      setCopied(false);
      scrollToTop();
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/galleries/${encodeURIComponent(slug)}/review`, {
        method: "DELETE",
        cache: "no-store",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.error === "string" ? data.error : "failed");
        return;
      }
      setReview(null);
      setRating(0);
      setBody("");
      setPhotoId(null);
      setKeepPrivate(false);
      setConfirmDelete(false);
      setMode("form");
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  };

  // Copies the words, then lets the link open Google's form.
  const copyForGoogle = () => {
    if (!review) return;
    navigator.clipboard?.writeText(review.body).then(
      () => setCopied(true),
      () => {},
    );
  };

  const fieldError = (f: "rating" | "body" | "name" | "photo") =>
    error && FIELD[error] === f ? (
      <p id={`${id}-${f}-err`} role="alert" className="text-[12px] text-destructive">
        {errorText(error)}
      </p>
    ) : null;

  const shownRating = hover || rating;
  const google = PROFILE.googleReview;

  return (
    <section
      ref={top}
      id="review"
      aria-labelledby={`${id}-h`}
      className="mx-auto flex w-full max-w-xl scroll-mt-20 flex-col gap-4 px-4 py-10 sm:px-6"
    >
      {mode === "form" && (
        <>
          <div className="flex flex-col gap-1">
            <h2 id={`${id}-h`} className="text-xl font-bold tracking-tight">
              {review ? t("reviews.editTitle") : t("reviews.title")}
            </h2>
            {!review && <p className="text-pretty text-[13px] leading-relaxed text-muted-foreground sm:text-sm">{t("reviews.lead")}</p>}
          </div>

          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[12.5px] font-medium text-muted-foreground">{t("reviews.ratingLabel")}</legend>
              <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label
                    key={n}
                    onMouseEnter={() => setHover(n)}
                    className="grid size-10 cursor-pointer place-items-center rounded-md transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-foreground/40 active:scale-90"
                  >
                    <input
                      type="radio"
                      name={`${id}-rating`}
                      value={n}
                      checked={rating === n}
                      onChange={() => {
                        setRating(n);
                        if (error === "rating") setError(null);
                      }}
                      aria-label={t("reviews.starsLabel", { n })}
                      className="sr-only"
                    />
                    <Star
                      aria-hidden
                      className={`size-7 transition-colors ${n <= shownRating ? "fill-current text-accent-warm" : "text-foreground/25"}`}
                      strokeWidth={n <= shownRating ? 0 : 1.5}
                    />
                  </label>
                ))}
              </div>
              {fieldError("rating")}
            </fieldset>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-body`} className="text-[12.5px] font-medium text-muted-foreground">
                {t("reviews.bodyLabel")}
              </label>
              <textarea
                id={`${id}-body`}
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  if (error === "body") setError(null);
                }}
                rows={4}
                maxLength={REVIEW_BODY_MAX}
                placeholder={t("reviews.bodyPlaceholder")}
                aria-invalid={error === "body"}
                aria-describedby={error === "body" ? `${id}-body-err` : undefined}
                className={`${INPUT} min-h-28 resize-y py-2.5 leading-relaxed`}
              />
              {body.length > REVIEW_BODY_MAX - 150 && (
                <p className="text-right text-[11.5px] tabular-nums text-muted-foreground">
                  {body.length}/{REVIEW_BODY_MAX}
                </p>
              )}
              {fieldError("body")}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-name`} className="text-[12.5px] font-medium text-muted-foreground">
                {t("reviews.nameLabel")}
              </label>
              <input
                id={`${id}-name`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error === "name") setError(null);
                }}
                maxLength={REVIEW_NAME_MAX}
                autoComplete="given-name"
                placeholder={t("reviews.namePlaceholder")}
                aria-invalid={error === "name"}
                aria-describedby={error === "name" ? `${id}-name-err` : undefined}
                className={`${INPUT} h-10`}
              />
              {fieldError("name")}
            </div>

            {/* The photo: none unless they choose one. */}
            <div className="flex flex-col gap-1.5">
              {chosen ? (
                <div className="flex items-center gap-3">
                  <PhotoFrame
                    ladder={chosen.ladder}
                    src={chosen.src}
                    thumbhash={chosen.thumbhash}
                    alt=""
                    sizes="56px"
                    className="size-14 shrink-0 rounded-md"
                  />
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-[12.5px] text-muted-foreground">{t("reviews.photoChosen")}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPicking(true)}
                        className="btn-glass h-8 whitespace-nowrap px-3 text-[12.5px] font-semibold"
                      >
                        {t("reviews.changePhoto")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoId(null);
                          if (error === "photo_not_found") setError(null);
                        }}
                        className="h-8 whitespace-nowrap px-2 text-[12.5px] font-semibold text-muted-foreground transition hover:text-foreground"
                      >
                        {t("reviews.removePhoto")}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-start gap-1">
                  <button
                    type="button"
                    onClick={() => setPicking(true)}
                    disabled={photos.length === 0}
                    className="btn-glass inline-flex h-9 items-center gap-2 whitespace-nowrap px-3 text-[13px] font-semibold disabled:opacity-50"
                  >
                    <ImagePlus aria-hidden className="size-4 text-muted-foreground" />
                    {t("reviews.addPhoto")}
                  </button>
                  <p className="text-[12px] text-muted-foreground">{t("reviews.photoHint")}</p>
                </div>
              )}
              {fieldError("photo")}
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug">
              <input
                type="checkbox"
                checked={keepPrivate}
                onChange={(e) => setKeepPrivate(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
              />
              <span>
                {t("reviews.keepPrivate")}
                <span className="block text-[12px] text-muted-foreground">{t("reviews.keepPrivateHint")}</span>
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="btn-glass-primary h-10 whitespace-nowrap px-5 text-[13.5px] font-semibold disabled:opacity-60"
              >
                {review ? t("reviews.save") : t("reviews.send")}
              </button>
              {review && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode("view");
                  }}
                  className="h-10 whitespace-nowrap px-3 text-[13px] font-semibold text-muted-foreground transition hover:text-foreground"
                >
                  {t("reviews.cancel")}
                </button>
              )}
            </div>
            {error && FIELD[error] === undefined && (
              <p role="alert" className="text-[12.5px] text-destructive">
                {errorText(error)}
              </p>
            )}
          </form>
        </>
      )}

      {mode !== "form" && review && (
        <>
          {mode === "thanks" ? (
            <div className="flex flex-col gap-1">
              <h2 id={`${id}-h`} className="flex items-center gap-2 text-xl font-bold tracking-tight">
                <Check aria-hidden className="size-5 text-accent-warm" strokeWidth={2.5} />
                {t("reviews.thanks", { name: review.name })}
              </h2>
              <p className="text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
                {review.shown ? t("reviews.thanksShown") : t("reviews.onlyMe")}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <h2 id={`${id}-h`} className="text-xl font-bold tracking-tight">
                {t("reviews.yours")}
              </h2>
              <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                {!review.shown && <Lock aria-hidden className="size-3.5" />}
                {review.shown ? t("reviews.onSite") : t("reviews.onlyMe")}
              </p>
            </div>
          )}

          <div className="rounded-lg bg-card p-4 ring-1 ring-border">
            <ReviewCard
              review={{
                rating: review.rating,
                body: review.body,
                name: review.name,
                date: review.date,
                reply: review.reply,
                photo: review.photoId ? (byId.get(review.photoId) ?? null) : null,
              }}
            />
          </div>

          {google && review.shown && (
            <div className="flex flex-col gap-2 rounded-lg p-4 ring-1 ring-border">
              <p className="text-pretty text-[13px] leading-relaxed">{t("reviews.googleLead")}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <a
                  href={google}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={copyForGoogle}
                  className="btn-glass inline-flex h-9 items-center whitespace-nowrap px-3.5 text-[13px] font-semibold"
                >
                  {t("reviews.google")}
                </a>
                {copied && (
                  <span role="status" className="text-[12px] text-muted-foreground">
                    {t("reviews.copied")}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {confirmDelete ? (
              <>
                <span className="text-[13px]">{t("reviews.deleteAsk")}</span>
                <button
                  type="button"
                  onClick={remove}
                  disabled={busy}
                  className="btn-glass h-9 whitespace-nowrap px-3 text-[13px] font-semibold text-destructive disabled:opacity-60"
                >
                  {t("reviews.deleteYes")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-9 whitespace-nowrap px-2 text-[13px] font-semibold text-muted-foreground transition hover:text-foreground"
                >
                  {t("reviews.cancel")}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={startEdit}
                  className="btn-glass h-9 whitespace-nowrap px-3.5 text-[13px] font-semibold"
                >
                  {t("reviews.edit")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="h-9 whitespace-nowrap px-2 text-[13px] font-semibold text-muted-foreground transition hover:text-foreground"
                >
                  {t("reviews.delete")}
                </button>
              </>
            )}
          </div>
          {error && (
            <p role="alert" className="text-[12.5px] text-destructive">
              {errorText(error)}
            </p>
          )}
        </>
      )}

      {picking && (
        <PhotoPicker
          photos={photos}
          chosen={photoId}
          onChoose={(pid) => {
            setPhotoId(pid);
            setPicking(false);
            if (error === "photo_not_found") setError(null);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </section>
  );
}

/** The gallery's photos in a sheet, to choose the one shown with the review. */
function PhotoPicker({
  photos,
  chosen,
  onChoose,
  onClose,
}: {
  photos: AlbumPhoto[];
  chosen: string | null;
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-lg bg-card ring-1 ring-border sm:rounded-lg"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <h3 id={titleId} className="text-[15px] font-bold">
            {t("reviews.pickPhoto")}
          </h3>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t("reviews.cancel")}
            className="grid size-8 place-items-center rounded-md text-muted-foreground transition hover:text-foreground"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
        <ul className="grid grid-cols-3 gap-1.5 overflow-y-auto overscroll-contain px-4 pb-4 sm:grid-cols-4">
          {photos.map((p, i) =>
            p.id ? (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onChoose(p.id as string)}
                  aria-pressed={chosen === p.id}
                  aria-label={t("reviews.photoNumber", { n: i + 1 })}
                  className={`relative block w-full overflow-hidden rounded-md ring-offset-2 ring-offset-card transition active:scale-[0.97] ${
                    chosen === p.id ? "ring-2 ring-accent-warm" : "hover:opacity-85"
                  }`}
                >
                  <PhotoFrame
                    ladder={p.ladder}
                    src={p.src}
                    thumbhash={p.thumbhash}
                    alt=""
                    sizes="(min-width: 640px) 160px, 33vw"
                    className="aspect-square w-full"
                  />
                  {chosen === p.id && (
                    <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-accent-warm text-white">
                      <Check aria-hidden className="size-3" strokeWidth={3} />
                    </span>
                  )}
                </button>
              </li>
            ) : null,
          )}
        </ul>
      </div>
    </div>
  );
}
