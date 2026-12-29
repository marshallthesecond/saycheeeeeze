"use client";

// "Continue with Telegram" and "Continue with Google", wherever they are
// offered: the sheet, the account page, the end of a booking.
//
// Plain links to /api/account/sign-in, so a tap goes straight there.
//
// Google refuses to sign anyone in from the browser inside Instagram,
// Facebook, TikTok or Telegram, which is where many people open the site from.
// There its button becomes a way out to the phone's own browser.

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ExternalLink, Send } from "lucide-react";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { signInHref, type SignInMethod } from "@/src/lib/visitor/config";

/** Telegram's blue, dark enough for white text (4.9:1). */
const TELEGRAM_TINT = "#1A78A8";

/** "inside-android" and "inside-ios": a browser inside another app, where Google refuses. */
type Browser = "ordinary" | "inside-android" | "inside-ios";

const INSIDE = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|Telegram-Android|VKAndroidApp|Snapchat|Line\/|; wv\)/i;

function readBrowser(): Browser {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return INSIDE.test(ua) ? "inside-android" : "ordinary";
  if (/iPhone|iPad|iPod/i.test(ua)) {
    // Telegram on an iPhone leaves the browser's name alone, but adds itself to the page.
    return INSIDE.test(ua) || "TelegramWebviewProxy" in window ? "inside-ios" : "ordinary";
  }
  return "ordinary";
}
const never = () => () => {};

/** Android opens this in the phone's default browser. */
function intentHref(): string {
  const { host, pathname, search } = window.location;
  return `intent://${host}${pathname}${search}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
}

export function GoogleMark({ className = "" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- Google's own mark, a small vector
  return <img src="/brand/google.svg" alt="" width={16} height={16} className={className} />;
}

export default function SignInButtons({
  next,
  onLeave,
  telegramLabel,
  googleLabel,
}: {
  /** Where to come back to; without it, this page. */
  next?: string;
  onLeave?: () => void;
  telegramLabel?: string;
  googleLabel?: string;
}) {
  const { t } = useT();
  const browser = useSyncExternalStore(never, readBrowser, (): Browser => "ordinary");
  const [leaving, setLeaving] = useState<SignInMethod | null>(null);
  const [copied, setCopied] = useState(false);

  // Coming back with the Back button finds the page as it was left.
  useEffect(() => {
    const onShow = () => setLeaving(null);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const go = (method: SignInMethod) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (leaving) return e.preventDefault();
    // The address as it is at this moment: the photo that is open is in it.
    const { pathname, search, hash } = window.location;
    e.currentTarget.href = signInHref(method, next ?? `${pathname}${search}${hash}`);
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    onLeave?.();
    setLeaving(method);
  };

  const row = "flex h-11 w-full items-center justify-center gap-2.5 whitespace-nowrap px-4 text-[14px] font-semibold";
  const label = (method: SignInMethod, own: string | undefined, usual: string) =>
    leaving === method ? t("account.opening") : (own ?? t(usual));

  return (
    <div className="flex w-full flex-col gap-2">
      <a
        href={signInHref("telegram", next ?? "/")}
        onClick={go("telegram")}
        aria-busy={leaving === "telegram"}
        className={`btn-glass-primary ${row}`}
        style={{ "--btn-tint": TELEGRAM_TINT, color: "#fff" } as CSSProperties}
      >
        <Send aria-hidden className="size-4 shrink-0" />
        {label("telegram", telegramLabel, "account.withTelegram")}
      </a>

      {browser === "ordinary" ? (
        <a href={signInHref("google", next ?? "/")} onClick={go("google")} aria-busy={leaving === "google"} className={`btn-glass ${row}`}>
          <GoogleMark className="size-4 shrink-0" />
          {label("google", googleLabel, "account.withGoogle")}
        </a>
      ) : (
        <div className="flex flex-col gap-1.5">
          {browser === "inside-android" ? (
            <a
              href="#"
              onClick={(e) => {
                e.currentTarget.href = intentHref();
              }}
              className={`btn-glass ${row}`}
            >
              <ExternalLink aria-hidden className="size-4 shrink-0" />
              {t("account.openInBrowser")}
            </a>
          ) : (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                } catch {
                  // The hint under the button says what to do by hand.
                }
              }}
              className={`btn-glass ${row}`}
            >
              <ExternalLink aria-hidden className="size-4 shrink-0" />
              {copied ? t("common.copied") : t("account.copyLink")}
            </button>
          )}
          <p className="text-center text-[12px] leading-snug text-muted-foreground">
            {t(browser === "inside-android" ? "account.insideAndroid" : "account.insideIos")}
          </p>
        </div>
      )}
    </div>
  );
}
