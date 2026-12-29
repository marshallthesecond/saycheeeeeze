"use client";

// The door, and also the expired notice — same screen, different copy.
//
// Borrows nothing new: same near-black background, white pill for the primary
// action, white/[0.07] for the secondary, same tap targets as the 404 and the
// portfolio error page. Someone who lands here should still feel like they're
// on the site, not at a login wall bolted onto it.
//
// The copy does one job: tell someone without a code how to get one. That gets
// a button rather than a sentence.

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, Lock, Send, Mail, Clock } from "lucide-react";

import { CONTACT } from "@/src/lib/gallery";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { useAccount } from "@/src/components/account/AccountProvider";
import StickyHeader from "@/src/components/common/StickyHeader";

interface Props {
  slug: string;
  title: string;
  state: "locked" | "expired";
  photoCount?: number;
  dateLabel?: string;
}

export default function GalleryGate({
  slug,
  title,
  state,
  photoCount,
  dateLabel,
}: Props) {
  const router = useRouter();
  const { t, locale } = useT();
  const { status: account, askToSignIn } = useAccount();

  // Same fallback AlbumView uses: English until the key exists, never a raw
  // "gallery.unlock" on screen. All three languages resolve today; this stays
  // as a net for the next string somebody adds.
  const tx = useCallback(
    (key: string, fallback: string, vars?: Record<string, string | number>) => {
      const value = t(key, vars);
      if (value !== key) return value;
      return vars
        ? Object.entries(vars).reduce(
            (out, [k, v]) => out.replaceAll(`{${k}}`, String(v)),
            fallback,
          )
        : fallback;
    },
    [t],
  );

  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "checking" | "error" | "locked-out">(
    "idle",
  );

  const submit = useCallback(async () => {
    if (!code.trim() || status === "checking") return;
    setStatus("checking");

    try {
      const res = await fetch("/api/galleries/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, code }),
      });

      if (res.ok) {
        // Cookie is set; re-render the server component, which now takes the
        // unlocked branch.
        router.refresh();
        return;
      }

      setStatus(res.status === 429 ? "locked-out" : "error");
    } catch {
      setStatus("error");
    }
  }, [code, slug, status, router]);

  const isExpired = state === "expired";

  const askForAccess = isExpired
    ? tx(
        "gate.askRestore",
        'Hi — the gallery "{title}" has expired. Could you put it back up?',
        { title },
      )
    : tx("gate.askAccess", 'Hi — could I get the code for the "{title}" gallery?', {
        title,
      });

  const mailSubject = tx("gate.mailSubject", "Gallery access — {title}", { title });

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 pb-28 text-center text-foreground">
      {/* The same bar the rest of the site uses, so the door doesn't read as a
          login wall bolted onto a different product. */}
      <StickyHeader
        title="saycheeeeeze"
        fadeOver={200}
        variant="wordmark"
        backHref={`/${locale}/about`}
      />

      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-80"
        style={{
          background:
            "linear-gradient(to bottom, color-mix(in oklab, var(--secondary) 28%, transparent) 0%, transparent 100%)",
        }}
      />

      <div className="relative z-10 flex w-full max-w-xs flex-col items-center gap-6">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-foreground/10">
          {isExpired ? (
            <Clock className="h-7 w-7 text-foreground/70" />
          ) : (
            <Lock className="h-7 w-7 text-foreground/70" />
          )}
        </span>

        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            {isExpired
              ? tx("gate.expiredEyebrow", "No longer available")
              : tx("gate.eyebrow", "Private gallery")}
          </p>
          <h1 className="mt-2 text-2xl font-extrabold leading-tight tracking-tight">
            {title}
          </h1>

          {isExpired ? (
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {tx(
                "gate.expiredBody",
                "This gallery came down after its delivery window. Message me and I'll put it back up.",
              )}
            </p>
          ) : (
            <>
              {(dateLabel || photoCount) && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {[
                    dateLabel,
                    photoCount
                      ? tx("gate.photos", "{n} photos", { n: photoCount })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {tx("gate.body", "Enter the code I sent you to open it.")}
              </p>
            </>
          )}
        </div>

        {!isExpired && (
          <div className="flex w-full flex-col gap-2">
            <input
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (status === "error") setStatus("idle");
              }}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              aria-label={tx("gate.codeLabel", "Gallery code")}
              aria-invalid={status === "error"}
              placeholder={tx("gate.placeholder", "Your code")}
              disabled={status === "locked-out"}
              className="w-full rounded-lg border border-input bg-foreground/5 px-5 text-center font-mono tracking-[0.2em] text-foreground placeholder:tracking-normal placeholder:font-sans placeholder:text-muted-foreground focus:border-ring focus:outline-none disabled:opacity-50"
              style={{ minHeight: "3rem" }}
            />

            <button
              onClick={submit}
              disabled={
                !code.trim() || status === "checking" || status === "locked-out"
              }
              className="btn-glass-primary flex min-h-12 w-full items-center justify-center text-sm font-bold"
            >
              {status === "checking"
                ? tx("gate.checking", "Checking…")
                : tx("gate.open", "Open gallery")}
            </button>

            {/* Errors say what happened and what to do, in the site's voice.
                They don't apologise and they don't hint at whether the slug
                exists — a wrong code and a wrong URL read identically. */}
            {status === "error" && (
              <p role="alert" className="flex items-center justify-center gap-1.5 text-xs text-destructive">
                <CircleAlert aria-hidden className="h-3.5 w-3.5 shrink-0" />
                {tx("gate.wrong", "That code didn't work. Check it and try again.")}
              </p>
            )}
            {status === "locked-out" && (
              <p role="alert" className="flex items-center justify-center gap-1.5 text-xs text-destructive">
                <CircleAlert aria-hidden className="h-3.5 w-3.5 shrink-0" />
                {tx(
                  "gate.tooMany",
                  "Too many tries. Wait fifteen minutes, or message me below.",
                )}
              </p>
            )}

            {/* Saved to an account before (2026-12-29): signing in opens it,
                on this device too. */}
            {account === "out" && (
              <button
                type="button"
                onClick={() => askToSignIn({ reason: "account" })}
                className="min-h-9 text-[13px] text-muted-foreground transition hover:text-foreground"
              >
                {tx("gate.signIn", "Saved it to your account? Sign in")}
              </button>
            )}
          </div>
        )}

        {/* The way out for someone with no code. This is the point of the
            screen for everyone who isn't the client. */}
        <div className="flex w-full flex-col gap-2">
          <p className="text-[11px] uppercase tracking-widest text-muted-foreground">
            {isExpired
              ? tx("gate.expiredHelp", "Ask me to restore it")
              : tx("gate.noCode", "No code, or it stopped working?")}
          </p>

          <a
            href={`https://t.me/${CONTACT.telegram}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-glass flex min-h-12 w-full items-center justify-center gap-2 text-sm font-semibold"
          >
            <Send className="h-4 w-4" />
            {tx("gate.telegram", "Message me on Telegram")}
          </a>

          <a
            href={`mailto:${CONTACT.email}?subject=${encodeURIComponent(
              mailSubject,
            )}&body=${encodeURIComponent(askForAccess)}`}
            className="btn-glass flex min-h-12 w-full items-center justify-center gap-2 text-sm font-semibold"
          >
            <Mail className="h-4 w-4" />
            {tx("gate.email", "Email me")}
          </a>
        </div>

        <Link
          href={`/${locale}`}
          className="text-xs text-muted-foreground transition hover:text-foreground"
        >
          ← {tx("gallery.back", "Back to saycheeeeze")}
        </Link>
      </div>
    </div>
  );
}