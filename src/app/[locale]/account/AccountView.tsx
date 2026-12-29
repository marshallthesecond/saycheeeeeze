"use client";

// What the account page shows. The server has read everything (page.tsx);
// this is the layout and the few things one can do here.

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Send } from "lucide-react";
import { initialOf } from "@/src/components/account/AccountButton";
import EditableName from "@/src/components/account/EditableName";
import SignInButtons, { GoogleMark } from "@/src/components/account/SignInButtons";
import { CommentItem } from "@/src/components/comments/Comments";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import StickyHeader from "@/src/components/common/StickyHeader";
import { CARD } from "@/src/components/profile/RailCards";
import type { BookingStatus } from "@/src/lib/availability";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import {
  SIGN_IN_METHODS,
  signInHref,
  type SignInMethod,
  type SignInProblem,
  type VisitorView,
} from "@/src/lib/visitor/config";
import type { AccountComment, AccountGallery } from "@/src/lib/visitor/data";

export interface BookingRow {
  ref: string;
  title: string;
  when: string;
  price: string;
  status: BookingStatus;
  coming: boolean;
  /** The bot's link, when it does not write about this booking yet. */
  updatesHref: string | null;
}

const PAGE = "mx-auto flex w-full max-w-2xl flex-col px-4 pb-32 sm:px-6";
const TOP = { paddingTop: "calc(4.25rem + env(safe-area-inset-top))" };

/** The page without an account to show: signed out, or not known. */
export function AccountShell({ state }: { state: "out" | "unavailable" }) {
  const { t, locale } = useT();
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <StickyHeader title={t("account.yours")} backHref={`/${locale}`} />
      <main className="mx-auto flex min-h-dvh w-full max-w-xs flex-col justify-center gap-4 px-4 pb-28 pt-20">
        {state === "out" ? (
          <>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{t("account.reason.account.title")}</h1>
              <p className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">{t("account.reason.account.body")}</p>
            </div>
            <SignInButtons next={`/${locale}/account`} />
            <Link
              href={`/${locale}/privacy`}
              className="self-center text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {t("account.privacy")}
            </Link>
          </>
        ) : (
          <>
            <p className="text-[15px]">{t("account.loadFailed")}</p>
            {/* A real page load: it is the server's answer that is wanted. */}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-glass h-10 self-start whitespace-nowrap px-4 text-[13px] font-semibold"
            >
              {t("common.tryAgain")}
            </button>
          </>
        )}
      </main>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-9 flex flex-col gap-3">
      <h2 id={id} className="text-lg font-bold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Avatar({ visitor }: { visitor: VisitorView }) {
  const [broken, setBroken] = useState(false);
  if (visitor.picture && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- theirs, from Google or Telegram, seen by nobody else
      <img
        src={visitor.picture}
        alt=""
        width={52}
        height={52}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        // It may have failed before this page's script was there to hear it.
        ref={(el) => {
          if (el?.complete && el.naturalWidth === 0) setBroken(true);
        }}
        className="size-13 shrink-0 rounded-lg object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden
      className="grid size-13 shrink-0 place-items-center rounded-lg bg-primary text-xl font-bold text-primary-foreground"
    >
      {initialOf(visitor.name)}
    </span>
  );
}

export default function AccountView({
  visitor,
  galleries,
  bookings,
  comments: initialComments,
  connectProblem,
}: {
  visitor: VisitorView;
  galleries: AccountGallery[];
  bookings: BookingRow[];
  comments: AccountComment[];
  connectProblem: SignInProblem | null;
}) {
  const { t, locale } = useT();
  const [name, setName] = useState(visitor.name);
  const [comments, setComments] = useState(initialComments);

  const removeComment = async (c: AccountComment): Promise<boolean> => {
    try {
      const res = await fetch(`/api/albums/${encodeURIComponent(c.albumSlug)}/comments`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ id: c.id }),
      });
      if (!res.ok && res.status !== 404) return false;
      setComments((list) => list.filter((x) => x.id !== c.id));
      return true;
    } catch {
      return false;
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <StickyHeader title={t("account.yours")} backHref={`/${locale}`} fadeOver={60} />
      <main className={PAGE} style={TOP}>
        <h1 className="sr-only">{t("account.yours")}</h1>
        <div className="flex items-center gap-3.5">
          <Avatar visitor={{ ...visitor, name }} />
          <EditableName name={name} label={name} onChanged={setName} className="text-xl font-bold leading-tight tracking-tight" />
        </div>

        <Section id="acc-galleries" title={t("account.galleries")}>
          {galleries.length === 0 ? (
            <p className="text-[13.5px] leading-relaxed text-muted-foreground">{t("account.galleriesEmpty")}</p>
          ) : (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">
              {galleries.map((g) => (
                <li key={g.slug}>
                  <Link href={`/${locale}/galleries/${g.slug}`} className="group flex flex-col gap-2">
                    <PhotoFrame
                      ladder={g.cover}
                      src={undefined}
                      thumbhash={g.coverThumbhash}
                      accent={g.accent}
                      alt=""
                      sizes="(min-width: 640px) 210px, 46vw"
                      className="aspect-square w-full rounded-lg transition group-hover:opacity-90"
                    />
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold leading-snug [overflow-wrap:anywhere]">{g.title}</span>
                      <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">
                        {g.expired
                          ? t("account.galleryClosed")
                          : [g.dateLabel, g.photoCount ? t("picker.photos", { n: g.photoCount }) : null].filter(Boolean).join(", ")}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="acc-bookings" title={t("account.bookings")}>
          {bookings.length === 0 ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13.5px] text-muted-foreground">
              {t("account.bookingsEmpty")}
              <Link href={`/${locale}/book`} className="font-semibold text-foreground underline-offset-2 hover:underline">
                {t("account.book")}
              </Link>
            </p>
          ) : (
            <ul className={`${CARD} divide-y divide-border py-1`}>
              {bookings.map((b) => (
                <li key={b.ref} className="flex flex-col gap-1 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 text-[14px] font-semibold leading-snug [overflow-wrap:anywhere]">{b.title}</p>
                    <p
                      className={`shrink-0 whitespace-nowrap text-[12.5px] font-semibold ${
                        b.status === "confirmed" ? "text-accent-warm" : "text-muted-foreground"
                      }`}
                    >
                      {t(`account.status.${b.status}`)}
                    </p>
                  </div>
                  <p className="text-[13px] leading-snug text-muted-foreground">{b.when}</p>
                  <p className="text-[13px] leading-snug text-muted-foreground">
                    {b.price}, {b.ref}
                  </p>
                  {b.updatesHref && (
                    <a
                      href={b.updatesHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-glass mt-1.5 inline-flex h-8 items-center gap-1.5 self-start whitespace-nowrap px-3 text-[12.5px] font-semibold"
                    >
                      <Send aria-hidden className="size-3.5" />
                      {t("book.getUpdates")}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        {comments.length > 0 && (
          <Section id="acc-comments" title={t("account.comments")}>
            <ul className={`${CARD} divide-y divide-border py-1`}>
              {comments.map((c) => (
                <CommentItem
                  key={c.id}
                  comment={{ id: c.id, photoId: null, name: "", body: c.body, reply: c.reply, date: c.date, mine: true }}
                  title={
                    <Link href={`/${locale}/albums/${c.albumSlug}#comments`} className="underline-offset-2 hover:underline">
                      {c.albumTitle}
                    </Link>
                  }
                  mine
                  onDelete={() => removeComment(c)}
                />
              ))}
            </ul>
          </Section>
        )}

        <Section id="acc-methods" title={t("account.methods")}>
          <Methods methods={visitor.methods} problem={connectProblem} />
        </Section>

        <Leaving />
      </main>
    </div>
  );
}

/** Google and Telegram: connect the other one, disconnect one of two. */
function Methods({ methods, problem }: { methods: SignInMethod[]; problem: SignInProblem | null }) {
  const { t, locale } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [asking, setAsking] = useState<SignInMethod | null>(null);
  const [busy, setBusy] = useState<SignInMethod | null>(null);
  const [error, setError] = useState<string | null>(
    problem && problem !== "cancelled" ? `account.problems.${problem}` : null,
  );

  // Said once: a refresh should not say it again.
  useEffect(() => {
    if (problem) window.history.replaceState(null, "", pathname);
  }, [problem, pathname]);

  const disconnect = async (method: SignInMethod) => {
    setBusy(method);
    setError(null);
    try {
      const res = await fetch("/api/account/methods", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ method, locale }),
      });
      if (res.ok) router.refresh();
      else setError("account.saveFailed");
    } catch {
      setError("account.saveFailed");
    }
    setBusy(null);
    setAsking(null);
  };

  return (
    <>
      <ul className={`${CARD} divide-y divide-border py-1`}>
        {SIGN_IN_METHODS.map((method) => {
          const on = methods.includes(method);
          return (
            <li key={method} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 py-2">
              {method === "telegram" ? (
                <Send aria-hidden className="size-4 shrink-0 text-[#4DB2E8]" />
              ) : (
                <GoogleMark className="size-4 shrink-0" />
              )}
              <span className="flex-1 text-[14px] font-medium">{method === "telegram" ? "Telegram" : "Google"}</span>
              {!on ? (
                <a
                  href={`${signInHref(method, `/${locale}/account`)}&connect=1`}
                  className="btn-glass inline-flex h-8 items-center whitespace-nowrap px-3 text-[12.5px] font-semibold"
                >
                  {t("account.connect")}
                </a>
              ) : asking === method ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void disconnect(method)}
                    disabled={busy !== null}
                    className="btn-glass h-8 whitespace-nowrap px-3 text-[12.5px] font-semibold text-destructive"
                  >
                    {t("account.disconnectYes")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAsking(null)}
                    className="h-8 whitespace-nowrap px-1 text-[12.5px] font-semibold text-muted-foreground hover:text-foreground"
                  >
                    {t("comments.cancel")}
                  </button>
                </span>
              ) : methods.length > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAsking(method);
                  }}
                  className="h-8 whitespace-nowrap text-[12.5px] font-semibold text-muted-foreground hover:text-foreground"
                >
                  {t("account.disconnect")}
                </button>
              ) : (
                <span className="text-[12.5px] text-muted-foreground">{t("account.connected")}</span>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {t(error)}
        </p>
      )}
    </>
  );
}

/** Signing out, and deleting the account. Both end with a fresh page. */
function Leaving() {
  const { t, locale } = useT();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leave = async (path: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, { method: "POST", cache: "no-store" });
      if (res.ok || res.status === 401) {
        window.location.assign(`/${locale}`);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error === "studio" ? "account.deleteStudio" : "account.saveFailed");
    } catch {
      setError("account.saveFailed");
    }
    setBusy(false);
  };

  return (
    <div className="mt-9 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => void leave("/api/account/sign-out")}
          disabled={busy}
          className="btn-glass inline-flex h-9 items-center gap-2 whitespace-nowrap px-3.5 text-[13px] font-semibold"
        >
          <LogOut aria-hidden className="size-4" />
          {t("account.signOut")}
        </button>
        {!asking && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="h-9 whitespace-nowrap text-[13px] font-medium text-muted-foreground hover:text-foreground"
          >
            {t("account.delete")}
          </button>
        )}
      </div>
      {asking && (
        <div role="group" aria-label={t("account.delete")} className={`${CARD} flex flex-col gap-3`}>
          <p className="text-[13.5px] leading-relaxed">{t("account.deleteAsk")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void leave("/api/account/delete")}
              disabled={busy}
              className="btn-glass h-9 whitespace-nowrap px-3.5 text-[13px] font-semibold text-destructive"
            >
              {t("account.deleteYes")}
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className="h-9 whitespace-nowrap text-[13px] font-semibold text-muted-foreground hover:text-foreground"
            >
              {t("comments.cancel")}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {t(error)}
        </p>
      )}
    </div>
  );
}
