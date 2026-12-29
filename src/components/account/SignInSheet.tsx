"use client";

// The sign-in sheet: from the bottom on a phone, in the middle on a computer.
// Opened by AccountProvider, over anything, the photo viewer included.

import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import type { SignInProblem } from "@/src/lib/visitor/config";
import type { SignInRequest } from "./AccountProvider";
import SignInButtons from "./SignInButtons";

export default function SignInSheet({
  request,
  problem,
  onClose,
}: {
  request: SignInRequest;
  problem: SignInProblem | null;
  onClose: () => void;
}) {
  const { t, locale } = useT();
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheet.current?.focus();

    // On the way down, before the photo viewer's own Escape and arrows hear it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.stopImmediatePropagation();
      } else if (e.key === "Tab") {
        const stops = [...(sheet.current?.querySelectorAll<HTMLElement>("a[href], button") ?? [])];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const to = e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : at === stops.length - 1 ? 0 : at + 1;
        e.preventDefault();
        stops[to]?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-80 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        ref={sheet}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-h"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-t-3xl bg-card p-5 text-foreground ring-1 ring-border outline-none sm:rounded-3xl"
        style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="signin-h" className="pt-1 text-lg font-semibold leading-tight">
            {t(`account.reason.${request.reason}.title`)}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="btn-glass grid size-8 shrink-0 place-items-center"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
          {t(`account.reason.${request.reason}.body`)}
        </p>
        {problem && (
          <p role="alert" className="mt-3 text-[13px] leading-snug text-destructive">
            {t(`account.problems.${problem}`)}
          </p>
        )}
        <div className="mt-4">
          <SignInButtons next={request.next} onLeave={request.onLeave} />
        </div>
        <p className="mt-3 text-center text-[12px] text-muted-foreground">
          <Link href={`/${locale}/privacy`} onClick={onClose} className="underline-offset-2 hover:text-foreground hover:underline">
            {t("account.privacy")}
          </Link>
        </p>
      </div>
    </div>
  );
}
