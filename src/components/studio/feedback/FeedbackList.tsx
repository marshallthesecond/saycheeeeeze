"use client";

// The lists on the Studio's Reviews page: each review or comment with what it
// is about, and Hide / Show, Pin to Home (reviews), Reply and Delete. Every
// change is saved at once and shown at once; if the save fails the item goes
// back and says why, on the item.

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { Eye, EyeOff, Lock, MessageSquareReply, Pin, PinOff, Star, Trash2 } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { studioGalleryPath } from "@/src/lib/studio/config";
import type { StudioComment, StudioFeedbackPhoto, StudioReview } from "@/src/lib/studio/feedback";
import {
  deleteComment,
  deleteReview,
  updateComment,
  updateReview,
  type FeedbackPatch,
  type FeedbackResult,
} from "@/src/app/studio/feedback-actions";
import { TEXTAREA } from "../fields";

// Compact buttons, their own classes rather than fields.tsx's with sizes laid
// over them (two heights in one class list: the stylesheet decides, not the
// order). Four of these share a row on a phone.
const SMALL =
  "inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-[12.5px] font-semibold transition " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";
const QUIET = `${SMALL} bg-foreground/6 text-foreground hover:bg-foreground/12`;
const PRIMARY = `${SMALL} bg-primary text-primary-foreground hover:bg-primary-hover`;
const DANGER = `${SMALL} border border-destructive text-destructive hover:ring-1 hover:ring-destructive`;
const REPLY_MAX = 1000;

type Props =
  | { kind: "reviews"; reviews: StudioReview[]; comments?: never }
  | { kind: "comments"; comments: StudioComment[]; reviews?: never };

export default function FeedbackList(props: Props) {
  const { t } = useT();
  const [reviews, setReviews] = useState(props.reviews ?? []);
  const [comments, setComments] = useState(props.comments ?? []);

  if (props.kind === "reviews") {
    if (reviews.length === 0) return <p className="mt-6 text-sm text-muted-foreground">{t("feedback.emptyReviews")}</p>;
    return (
      <ul className="mt-5 grid gap-2.5">
        {reviews.map((r) => (
          <ReviewItem
            key={r.id}
            review={r}
            onChange={(next) => setReviews((list) => list.map((x) => (x.id === r.id ? { ...x, ...next } : x)))}
            onGone={() => setReviews((list) => list.filter((x) => x.id !== r.id))}
          />
        ))}
      </ul>
    );
  }

  if (comments.length === 0) return <p className="mt-6 text-sm text-muted-foreground">{t("feedback.emptyComments")}</p>;
  return (
    <ul className="mt-5 grid gap-2.5">
      {comments.map((c) => (
        <CommentItem
          key={c.id}
          comment={c}
          onChange={(next) => setComments((list) => list.map((x) => (x.id === c.id ? { ...x, ...next } : x)))}
          onGone={() => setComments((list) => list.filter((x) => x.id !== c.id))}
        />
      ))}
    </ul>
  );
}

/** Saves one change: shown at once, put back if the save fails. */
function useSave() {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const say = (code: string) => {
    const key = `feedback.errors.${code}`;
    const text = t(key);
    setError(text === key ? t("feedback.errors.failed") : text);
  };

  const run = (action: () => Promise<FeedbackResult>, apply: () => void, undo: () => void) => {
    setError(null);
    apply();
    start(async () => {
      const result = await action().catch(() => ({ error: "failed" }) as FeedbackResult);
      if ("error" in result && result.error) {
        undo();
        say(result.error);
      }
    });
  };

  /** For a delete: the item goes only once it is gone, so a failure can still be said on it. */
  const runThen = (action: () => Promise<FeedbackResult>, done: () => void) => {
    setError(null);
    start(async () => {
      const result = await action().catch(() => ({ error: "failed" }) as FeedbackResult);
      if ("error" in result && result.error) say(result.error);
      else done();
    });
  };
  return { pending, error, run, runThen };
}

function Thumb({ photo }: { photo: StudioFeedbackPhoto }) {
  return (
    <PhotoFrame
      ladder={photo.ladder}
      src={photo.src}
      thumbhash={photo.thumbhash}
      alt={photo.fileName}
      sizes="48px"
      className="size-12 shrink-0 rounded-lg"
    />
  );
}

function Badge({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md bg-foreground/8 px-2 text-[12px] font-medium text-foreground/80">
      {icon}
      {children}
    </span>
  );
}

/** The reply under an item, and the box to write or change it. */
function ReplyBlock({
  reply,
  editing,
  onEdit,
  onCancel,
  onSave,
  pending,
}: {
  reply: string | null;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (text: string) => void;
  pending: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const [text, setText] = useState(reply ?? "");

  if (editing) {
    return (
      <div className="mt-3">
        <label className="sr-only" htmlFor={id}>
          {t("feedback.yourReply")}
        </label>
        <textarea
          id={id}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={REPLY_MAX}
          placeholder={t("feedback.replyPlaceholder")}
          className={`${TEXTAREA} min-h-20`}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={pending || text.trim() === ""} onClick={() => onSave(text)} className={PRIMARY}>
            {t("common.save")}
          </button>
          <button type="button" disabled={pending} onClick={onCancel} className={QUIET}>
            {t("common.cancel")}
          </button>
          {reply && (
            <button type="button" disabled={pending} onClick={() => onSave("")} className={QUIET}>
              {t("feedback.removeReply")}
            </button>
          )}
        </div>
      </div>
    );
  }
  if (!reply) return null;
  return (
    <div className="mt-3 border-l-2 border-primary/60 pl-3">
      <p className="text-[12px] font-semibold text-muted-foreground">{t("feedback.yourReply")}</p>
      <p className="whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]">{reply}</p>
      <button type="button" onClick={onEdit} className="mt-1 text-[12.5px] font-semibold text-muted-foreground hover:text-foreground">
        {t("feedback.editReply")}
      </button>
    </div>
  );
}

function DeleteButton({ onDelete, pending }: { onDelete: () => void; pending: boolean }) {
  const { t } = useT();
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button type="button" onClick={() => setArmed(true)} className={QUIET}>
        <Trash2 aria-hidden className="size-3.5" />
        {t("feedback.delete")}
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending} onClick={onDelete} className={DANGER}>
        {t("feedback.deleteConfirm")}
      </button>
      <button type="button" disabled={pending} onClick={() => setArmed(false)} className={QUIET}>
        {t("common.cancel")}
      </button>
    </span>
  );
}

function ReviewItem({
  review: r,
  onChange,
  onGone,
}: {
  review: StudioReview;
  onChange: (next: Partial<StudioReview>) => void;
  onGone: () => void;
}) {
  const { t } = useT();
  const { pending, error, run, runThen } = useSave();
  const [replying, setReplying] = useState(false);

  const patch = (p: FeedbackPatch, apply: Partial<StudioReview>, undo: Partial<StudioReview>) =>
    run(() => updateReview(r.id, p), () => onChange(apply), () => onChange(undo));

  const edited = new Date(r.updatedAt).getTime() - new Date(r.date).getTime() > 60_000;
  const meta = [r.when, edited ? t("feedback.edited") : null].filter(Boolean).join(", ");

  return (
    <li className={`rounded-xl border border-border bg-card p-3.5 ${r.hidden ? "opacity-70" : ""}`}>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span role="img" aria-label={t("feedback.stars", { n: r.rating })} className="inline-flex gap-0.5 text-primary">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  aria-hidden
                  className={`size-3.5 ${n <= r.rating ? "fill-current" : "text-foreground/20"}`}
                  strokeWidth={n <= r.rating ? 0 : 1.75}
                />
              ))}
            </span>
            <span className="text-sm font-semibold [overflow-wrap:anywhere]">{r.name}</span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            {r.gallerySlug ? (
              <Link href={studioGalleryPath(r.gallerySlug)} className="font-medium text-foreground/85 underline-offset-2 hover:underline">
                {r.galleryTitle}
              </Link>
            ) : (
              <span>{r.galleryTitle || t("feedback.galleryGone")}</span>
            )}
            {meta ? `, ${meta}` : ""}
          </p>
        </div>
        {r.photo && <Thumb photo={r.photo} />}
      </div>

      {(!r.shown || r.hidden || r.pinned) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!r.shown && <Badge icon={<Lock aria-hidden className="size-3" />}>{t("feedback.onlyForYou")}</Badge>}
          {r.hidden && <Badge icon={<EyeOff aria-hidden className="size-3" />}>{t("feedback.hiddenBadge")}</Badge>}
          {r.pinned && <Badge icon={<Pin aria-hidden className="size-3" />}>{t("feedback.pinnedBadge")}</Badge>}
        </div>
      )}

      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]">{r.body}</p>

      <ReplyBlock
        key={replying ? "edit" : "show"}
        reply={r.reply}
        editing={replying}
        onEdit={() => setReplying(true)}
        onCancel={() => setReplying(false)}
        pending={pending}
        onSave={(text) => {
          setReplying(false);
          patch({ reply: text }, { reply: text.trim() || null }, { reply: r.reply });
        }}
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.shown && (
          <button
            type="button"
            disabled={pending}
            onClick={() => patch({ hidden: !r.hidden }, { hidden: !r.hidden }, { hidden: r.hidden })}
            className={QUIET}
          >
            {r.hidden ? <Eye aria-hidden className="size-3.5" /> : <EyeOff aria-hidden className="size-3.5" />}
            {r.hidden ? t("feedback.show") : t("feedback.hide")}
          </button>
        )}
        {r.shown && !r.hidden && (
          <button
            type="button"
            disabled={pending}
            aria-pressed={r.pinned}
            onClick={() => patch({ pinned: !r.pinned }, { pinned: !r.pinned }, { pinned: r.pinned })}
            className={QUIET}
          >
            {r.pinned ? <PinOff aria-hidden className="size-3.5" /> : <Pin aria-hidden className="size-3.5" />}
            {r.pinned ? t("feedback.unpin") : t("feedback.pin")}
          </button>
        )}
        {!r.reply && !replying && (
          <button type="button" onClick={() => setReplying(true)} className={QUIET}>
            <MessageSquareReply aria-hidden className="size-3.5" />
            {t("feedback.reply")}
          </button>
        )}
        <DeleteButton pending={pending} onDelete={() => runThen(() => deleteReview(r.id), onGone)} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}

function CommentItem({
  comment: c,
  onChange,
  onGone,
}: {
  comment: StudioComment;
  onChange: (next: Partial<StudioComment>) => void;
  onGone: () => void;
}) {
  const { t, locale } = useT();
  const { pending, error, run, runThen } = useSave();
  const [replying, setReplying] = useState(false);

  const patch = (p: FeedbackPatch, apply: Partial<StudioComment>, undo: Partial<StudioComment>) =>
    run(() => updateComment(c.id, p), () => onChange(apply), () => onChange(undo));

  const about = c.photoId ? (c.photo?.fileName ?? "") : t("feedback.wholeAlbum");
  const meta = [about, c.when].filter(Boolean).join(", ");

  return (
    <li className={`rounded-xl border border-border bg-card p-3.5 ${c.hidden ? "opacity-70" : ""}`}>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold [overflow-wrap:anywhere]">{c.name}</p>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            <a
              href={`/${locale}/albums/${encodeURIComponent(c.gallerySlug)}#comments`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground/85 underline-offset-2 hover:underline"
            >
              {c.galleryTitle}
            </a>
            {meta ? `, ${meta}` : ""}
          </p>
        </div>
        {c.photo && <Thumb photo={c.photo} />}
      </div>

      {c.hidden && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge icon={<EyeOff aria-hidden className="size-3" />}>{t("feedback.hiddenBadge")}</Badge>
        </div>
      )}

      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]">{c.body}</p>

      <ReplyBlock
        key={replying ? "edit" : "show"}
        reply={c.reply}
        editing={replying}
        onEdit={() => setReplying(true)}
        onCancel={() => setReplying(false)}
        pending={pending}
        onSave={(text) => {
          setReplying(false);
          patch({ reply: text }, { reply: text.trim() || null }, { reply: c.reply });
        }}
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => patch({ hidden: !c.hidden }, { hidden: !c.hidden }, { hidden: c.hidden })}
          className={QUIET}
        >
          {c.hidden ? <Eye aria-hidden className="size-3.5" /> : <EyeOff aria-hidden className="size-3.5" />}
          {c.hidden ? t("feedback.show") : t("feedback.hide")}
        </button>
        {!c.reply && !replying && (
          <button type="button" onClick={() => setReplying(true)} className={QUIET}>
            <MessageSquareReply aria-hidden className="size-3.5" />
            {t("feedback.reply")}
          </button>
        )}
        <DeleteButton pending={pending} onDelete={() => runThen(() => deleteComment(c.id), onGone)} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
