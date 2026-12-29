"use client";

// Comments on a portfolio album (Marshall, 2026-12-28): the list under the
// photos, the panel in the photo viewer, and the form both use. The data is in
// useAlbumComments; the rules in /api/albums/[slug]/comments.
//
// A comment about one photo carries that photo's thumbnail and number, and
// opens it; a comment about the album has neither. Newest first. Writing one
// needs an account (2026-12-29); whoever wrote a comment can delete it.

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { useAccount } from "@/src/components/account/AccountProvider";
import EditableName from "@/src/components/account/EditableName";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import type { AlbumPhoto } from "@/src/lib/albums";
import {
  COMMENT_BODY_MAX,
  hasLink,
  shortDate,
  tidyText,
  type CommentView,
} from "@/src/lib/feedback-shared";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import type { AlbumComments } from "./useAlbumComments";

const PAGE = 20;

const INPUT =
  "w-full rounded-md bg-background px-3 text-base ring-1 ring-input placeholder:text-[13px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 aria-[invalid=true]:ring-destructive sm:text-sm";

function useErrorText() {
  const { t } = useT();
  return (code: string) => {
    const key = `comments.errors.${code}`;
    const value = t(key);
    return value === key ? t("comments.errors.failed") : value;
  };
}

/**
 * The form: the words and Post, under the name of the account. Without an
 * account, pressing Post opens the sign-in sheet and the words wait.
 */
export function CommentComposer({
  api,
  photoId,
  placeholder,
  className = "",
}: {
  api: AlbumComments;
  photoId: string | null;
  placeholder: string;
  className?: string;
}) {
  const { t, locale } = useT();
  const { status, visitor, askToSignIn, asking } = useAccount();
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = api.draftOf(photoId);

  // Back from signing in: the caret goes where it was.
  const { returned, received } = api;
  useEffect(() => {
    if (!returned || returned.photoId !== photoId) return;
    const el = box.current;
    if (el && !asking) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
    const frame = requestAnimationFrame(received);
    return () => cancelAnimationFrame(frame);
  }, [returned, received, photoId, asking]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    // Said where it happens, before anything is sent.
    if (tidyText(body).length < 2) return setError("body");
    if (hasLink(body)) return setError("links");
    setError(null);

    const signIn = () => askToSignIn({ reason: "comment", onLeave: () => api.keepDraft(photoId, body) });
    // Not known yet, or Supabase is slow to say: the server decides.
    if (status === "out") return signIn();

    setBusy(true);
    const failed = await api.post({ photoId, body, locale });
    setBusy(false);
    if (failed === "signed_out") signIn();
    else if (failed) setError(failed);
    else api.setDraft(photoId, "");
  };

  return (
    <form onSubmit={submit} noValidate className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={`${id}-body`} className="sr-only">
        {placeholder}
      </label>
      <textarea
        ref={box}
        id={`${id}-body`}
        value={body}
        onChange={(e) => {
          api.setDraft(photoId, e.target.value);
          if (error) setError(null);
        }}
        rows={2}
        maxLength={COMMENT_BODY_MAX}
        placeholder={placeholder}
        aria-invalid={error === "body" || error === "links"}
        aria-describedby={error ? `${id}-err` : undefined}
        className={`${INPUT} min-h-16 resize-y py-2 leading-relaxed`}
      />
      <div className="flex min-h-9 items-center justify-between gap-3">
        <span className="flex min-w-0 flex-1 text-[12.5px] text-muted-foreground">
          {visitor && (
            <EditableName
              name={visitor.name}
              label={t("comments.postingAs", { name: visitor.name })}
              // Their earlier comments carry the new name too.
              onChanged={() => void api.reload()}
            />
          )}
        </span>
        <button
          type="submit"
          disabled={busy}
          className="btn-glass-primary h-9 shrink-0 whitespace-nowrap px-4 text-[13px] font-semibold disabled:opacity-60"
        >
          {t("comments.post")}
        </button>
      </div>
      {error && (
        <p id={`${id}-err`} role="alert" className="text-[12px] text-destructive">
          {errorText(error)}
        </p>
      )}
    </form>
  );
}

/** One comment. */
export function CommentItem({
  comment,
  photo,
  number,
  title,
  mine,
  onDelete,
  onOpenPhoto,
}: {
  comment: CommentView;
  /** The photo it is about, when it is about one and the list shows it. */
  photo?: AlbumPhoto | null;
  number?: number;
  /** Instead of the writer's name: the album, on the writer's own account page. */
  title?: React.ReactNode;
  mine: boolean;
  onDelete: (id: string) => Promise<boolean>;
  onOpenPhoto?: (photoId: string) => void;
}) {
  const { t, locale } = useT();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const del = async () => {
    setBusy(true);
    const ok = await onDelete(comment.id);
    setBusy(false);
    if (!ok) setFailed(true);
  };

  const photoLabel = photo && number ? t("comments.photoNumber", { n: number }) : null;
  const meta = [photoLabel, shortDate(comment.date, locale)].filter(Boolean).join(", ");

  return (
    <li className="flex gap-3 py-3">
      {photo && onOpenPhoto && (
        <button
          type="button"
          onClick={() => onOpenPhoto(photo.id as string)}
          aria-label={t("comments.openPhoto", { n: number ?? 0 })}
          className="shrink-0 self-start rounded-md transition hover:opacity-85 active:scale-95"
        >
          <PhotoFrame
            ladder={photo.ladder}
            src={photo.src}
            thumbhash={photo.thumbhash}
            alt=""
            sizes="48px"
            className="size-12 rounded-md"
          />
        </button>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-[13px] leading-snug">
          <span className="font-semibold [overflow-wrap:anywhere]">{title ?? comment.name}</span>{" "}
          <span className="text-[12px] text-muted-foreground">{meta}</span>
        </p>
        <p className="whitespace-pre-line text-[13.5px] leading-relaxed [overflow-wrap:anywhere]">{comment.body}</p>
        {comment.reply && (
          <div className="mt-1.5 border-l-2 border-accent-warm/50 pl-3">
            <p className="text-[12px] font-semibold">{t("profile.name")}</p>
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
              {comment.reply}
            </p>
          </div>
        )}
        {mine && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
            {asking ? (
              <>
                <span>{t("comments.deleteAsk")}</span>
                <button
                  type="button"
                  onClick={del}
                  disabled={busy}
                  className="whitespace-nowrap font-semibold text-destructive disabled:opacity-60"
                >
                  {t("comments.delete")}
                </button>
                <button
                  type="button"
                  onClick={() => setAsking(false)}
                  className="whitespace-nowrap font-semibold text-muted-foreground hover:text-foreground"
                >
                  {t("comments.cancel")}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setFailed(false);
                  setAsking(true);
                }}
                className="whitespace-nowrap font-semibold text-muted-foreground hover:text-foreground"
              >
                {t("comments.delete")}
              </button>
            )}
            {failed && (
              <span role="alert" className="text-destructive">
                {t("comments.errors.failed")}
              </span>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** "Comments", after all the photos of an album. */
export function AlbumCommentsSection({
  api,
  photos,
  onOpenPhoto,
}: {
  api: AlbumComments;
  /** The album's photos, in its order: the numbers and the thumbnails. */
  photos: AlbumPhoto[];
  onOpenPhoto: (photoId: string) => void;
}) {
  const { t } = useT();
  const [shown, setShown] = useState(PAGE);
  if (api.status === "off") return null;

  const index = new Map(photos.map((p, i) => [p.id, i]));
  const list = api.comments.slice(0, shown);

  return (
    <section
      id="comments"
      aria-labelledby="comments-h"
      className="mx-auto flex w-full max-w-2xl scroll-mt-20 flex-col gap-3 px-4 py-10 sm:px-6"
    >
      <h2 id="comments-h" className="flex items-baseline gap-2 text-xl font-bold tracking-tight">
        {t("comments.title")}
        {api.comments.length > 0 && (
          <span className="text-[15px] font-semibold tabular-nums text-muted-foreground">{api.comments.length}</span>
        )}
      </h2>

      <CommentComposer api={api} photoId={null} placeholder={t("comments.albumPlaceholder")} />

      {api.status === "error" && (
        <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground">
          {t("comments.loadFailed")}
          <button type="button" onClick={api.reload} className="font-semibold text-foreground underline-offset-2 hover:underline">
            {t("comments.retry")}
          </button>
        </p>
      )}
      {api.status === "ready" && api.comments.length === 0 && (
        <p className="text-[13px] text-muted-foreground">{t("comments.empty")}</p>
      )}

      {list.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {list.map((c) => {
            const i = c.photoId ? index.get(c.photoId) : undefined;
            return (
              <CommentItem
                key={c.id}
                comment={c}
                photo={i !== undefined ? photos[i] : null}
                number={i !== undefined ? i + 1 : undefined}
                mine={api.isMine(c)}
                onDelete={api.remove}
                onOpenPhoto={onOpenPhoto}
              />
            );
          })}
        </ul>
      )}
      {api.comments.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="btn-glass h-9 self-center whitespace-nowrap px-4 text-[13px] font-semibold"
        >
          {t("comments.showMore")}
        </button>
      )}
    </section>
  );
}

/**
 * The panel in the photo viewer: this photo's comments and the form. Beside
 * the photo from 1024px, under it on a phone.
 */
export function PhotoCommentsPanel({
  api,
  photoId,
  onClose,
}: {
  api: AlbumComments;
  photoId: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const list = api.byPhoto.get(photoId) ?? [];

  return (
    <aside
      aria-label={t("comments.onPhoto")}
      onClick={(e) => e.stopPropagation()}
      className="flex max-h-[52dvh] min-h-0 shrink-0 flex-col border-t border-white/10 bg-background text-foreground lg:h-full lg:max-h-none lg:w-[360px] lg:border-l lg:border-t-0"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-3">
        <h2 className="flex items-baseline gap-2 text-[14px] font-bold">
          {t("comments.onPhoto")}
          {list.length > 0 && <span className="text-[12.5px] font-semibold tabular-nums text-muted-foreground">{list.length}</span>}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("comments.close")}
          className="grid size-8 place-items-center rounded-md text-muted-foreground transition hover:text-foreground"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 [touch-action:pan-y]">
        {list.length === 0 ? (
          <p className="py-3 text-[13px] text-muted-foreground">
            {api.status === "error" ? t("comments.loadFailed") : t("comments.emptyPhoto")}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-white/10">
            {list.map((c) => (
              <CommentItem key={c.id} comment={c} mine={api.isMine(c)} onDelete={api.remove} />
            ))}
          </ul>
        )}
      </div>
      <div className="shrink-0 border-t border-white/10 p-3 [touch-action:manipulation]">
        <CommentComposer api={api} photoId={photoId} placeholder={t("comments.photoPlaceholder")} />
      </div>
    </aside>
  );
}
