"use client";

// The share pop-up (Marshall, 2027-01-02: "Be creative"). Every Share on the
// site opens it instead of the device's own sheet.
//
// What you send is a postcard. Its front is the photo, or the album's first
// three as the link's preview shows them, with the name on the paper. Turned
// over (a tap on it, or the button on its corner) it has a stamp, the link
// where the address goes, and a QR code for someone standing next to you.
// Copying the link brings the postmark down on the card.
//
// Under it: Telegram, WhatsApp, pictures for an Instagram story (they open in
// the card's place, StoryPicker.tsx), the link, and the device's own share
// where the browser has one. For one photo that last button hands over the
// picture itself, and for several chosen photos that is the main button,
// because only the device can carry files.
//
// Rendered into <body>, over everything, the photo viewer included.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, Ellipsis, Image as ImageIcon, Link2, QrCode, Smartphone, Undo2, X } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import { countVisit } from "@/src/components/common/VisitCounter";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { fetchPhotoFile, prefetchPhotoFile, sharePhotoUrl } from "@/src/lib/gallery";
import { qrPath } from "@/src/lib/qr";
import {
  addressLines,
  canShareFiles,
  deviceShare,
  ratioOfPhoto,
  telegramShare,
  whatsappShare,
  type ShareTarget,
} from "@/src/lib/share";

// The designs are a good deal of drawing code: fetched when they are asked for.
const StoryPicker = lazy(() => import("./StoryPicker"));

const TELEGRAM =
  "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z";
const WHATSAPP =
  "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z";

const nothing = () => () => {};

/** `open(target)` shows the pop-up; render `sheet` anywhere (it goes into <body>). */
export function useShareSheet(): { open: (target: ShareTarget) => void; sheet: React.ReactNode } {
  const [target, setTarget] = useState<ShareTarget | null>(null);
  const close = useCallback(() => setTarget(null), []);
  return { open: setTarget, sheet: target && <ShareSheet target={target} onClose={close} /> };
}

function ShareSheet({ target, onClose }: { target: ShareTarget; onClose: () => void }) {
  const { t } = useT();
  const sheet = useRef<HTMLDivElement>(null);
  const [turned, setTurned] = useState(false);
  const [copied, setCopied] = useState(false);
  const [stories, setStories] = useState(false);
  const arrows = useRef<((by: -1 | 1) => void) | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Asked once, in the browser: the same answer for as long as the page lives.
  const hasShare = useSyncExternalStore(nothing, () => typeof navigator.share === "function", () => false);
  const hasFiles = useSyncExternalStore(nothing, canShareFiles, () => false);

  const { kind, url, title, photos } = target;
  const files = useMemo(() => (kind === "album" ? [] : photos.map((p) => sharePhotoUrl(p))), [kind, photos]);

  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheet.current?.focus({ preventScroll: true });

    // On the way down, before the photo viewer's own Escape and arrows hear it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.stopImmediatePropagation();
        arrows.current?.(e.key === "ArrowLeft" ? -1 : 1);
      } else if (e.key === "Tab") {
        const stops = [...(sheet.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled):not([tabindex='-1'])") ?? [])];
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

  // The bytes now: a phone refuses to share a file that was fetched after the
  // tap.
  useEffect(() => files.forEach(prefetchPhotoFile), [files]);

  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (copyTimer.current && clearTimeout(copyTimer.current)), []);
  const copy = useCallback(async () => {
    setProblem(null);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setProblem(t("share.copyFailed"));
      return;
    }
    countVisit("share", "link");
    setTurned(false);
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2600);
  }, [url, t]);

  /** The pictures themselves, through the device. */
  const sendFiles = useCallback(async () => {
    setProblem(null);
    setSending(true);
    try {
      const ready = await Promise.all(files.map(fetchPhotoFile));
      const result = await deviceShare({ files: ready, title });
      if (result === "shared") {
        countVisit("share", kind === "photos" ? "photos" : "photo");
        onClose();
      } else if (result === "unavailable") setProblem(t("share.filesFailed"));
    } catch {
      setProblem(t("share.filesFailed"));
    } finally {
      setSending(false);
    }
  }, [files, title, kind, onClose, t]);

  const sendLink = useCallback(async () => {
    const result = await deviceShare({ title, url });
    if (result === "shared") {
      countVisit("share", "device");
      onClose();
    }
  }, [title, url, onClose]);

  const openStories = () => {
    setProblem(null);
    setTurned(false);
    setStories(true);
    // The button that was pressed is about to go.
    sheet.current?.focus({ preventScroll: true });
  };

  const opened = (channel: string) => () => countVisit("share", channel);
  const heading =
    kind === "album" ? t("share.album") : kind === "photo" ? t("share.photo") : t("share.photos", { n: photos.length });
  const several = kind === "photos";

  return createPortal(
    <div
      data-share-sheet
      className="sc-share-in fixed inset-0 z-90 flex items-end justify-center bg-black/75 text-foreground backdrop-blur-sm sm:items-center"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      // React passes events from here on to the photo viewer's swipe handlers.
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      <div
        ref={sheet}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-h"
        onClick={(e) => e.stopPropagation()}
        className="sc-share-sheet max-h-dvh w-full max-w-sm overflow-y-auto rounded-t-3xl bg-card p-4 ring-1 ring-border outline-none sm:rounded-3xl"
        // No ring round the whole pop-up when the arrows are used in it.
        style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))", outline: "none" }}
      >
        <div className="flex items-center gap-2.5">
          {stories && (
            <button
              type="button"
              onClick={() => {
                setStories(false);
                sheet.current?.focus({ preventScroll: true });
              }}
              aria-label={t("share.back")}
              className="btn-glass grid size-8 shrink-0 place-items-center"
            >
              <ChevronLeft aria-hidden className="size-4" />
            </button>
          )}
          <h2 id="share-h" className="mr-auto text-base font-semibold leading-tight">
            {stories ? t("share.storyTitle") : heading}
          </h2>
          <button type="button" onClick={onClose} aria-label={t("common.close")} className="btn-glass grid size-8 shrink-0 place-items-center">
            <X aria-hidden className="size-4" />
          </button>
        </div>

        {stories ? (
          // As tall as the stories will be, so the pop-up doesn't jump.
          <Suspense fallback={<div className="h-[calc(min(54dvh,430px)+188px)]" />}>
            <StoryPicker target={target} onArrow={arrows} />
          </Suspense>
        ) : (
          <>
            {several ? (
              <Prints target={target} copied={copied} word={t("share.copied")} />
            ) : (
              <Postcard
                target={target}
                turned={turned}
                onTurn={() => {
                  if (!turned) countVisit("share", "qr");
                  setTurned((v) => !v);
                }}
                copied={copied}
              />
            )}

            {target.note && <p className="mb-3 text-center text-[13px] leading-snug text-muted-foreground">{target.note}</p>}

            {several && hasFiles && (
              <button
                type="button"
                onClick={sendFiles}
                disabled={sending}
                className="btn-glass-primary mb-4 flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold"
              >
                <Smartphone aria-hidden className="size-4" />
                {t(sending ? "share.preparing" : "share.sendPhotos", { n: photos.length })}
              </button>
            )}
            {several && (
              <p className="mb-2.5 text-center text-[13px] leading-snug text-muted-foreground">{t(hasFiles ? "share.orLink" : "share.onlyLink")}</p>
            )}

            <ul className="flex justify-center">
              <Way href={telegramShare(url, title)} onClick={opened("telegram")} label="Telegram">
                <svg aria-hidden viewBox="0 0 24 24" className="size-[22px]" fill="#2AABEE">
                  <path d={TELEGRAM} />
                </svg>
              </Way>
              <Way href={whatsappShare(url, title)} onClick={opened("whatsapp")} label="WhatsApp">
                <svg aria-hidden viewBox="0 0 24 24" className="size-[22px]" fill="#25D366">
                  <path d={WHATSAPP} />
                </svg>
              </Way>
              <Way onClick={openStories} label={t("share.story")} title={t("share.storyHint")}>
                <StoryIcon />
              </Way>
              <Way onClick={copy} label={t(copied ? "share.copied" : "share.link")} title={t("share.linkHint")}>
                {copied ? <Check aria-hidden className="size-5" /> : <Link2 aria-hidden className="size-5" />}
              </Way>
              {kind === "photo" && hasFiles ? (
                <Way onClick={sendFiles} disabled={sending} label={t("share.file")} title={t("share.fileHint")}>
                  <ImageIcon aria-hidden className={`size-5 ${sending ? "animate-pulse" : ""}`} />
                </Way>
              ) : (
                hasShare && (
                  <Way onClick={sendLink} label={t("share.more")} title={t("share.moreHint")}>
                    <Ellipsis aria-hidden className="size-5" />
                  </Way>
                )
              )}
            </ul>

            <p role="status" aria-live="polite" className={problem ? "mt-3 text-center text-[13px] leading-snug text-destructive" : "sr-only"}>
              {problem ?? (copied ? t("share.copiedLong") : "")}
            </p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** One way to send it: an icon and a word. */
function Way({
  href,
  onClick,
  label,
  title,
  disabled,
  children,
}: {
  href?: string;
  onClick: () => void;
  label: string;
  title?: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const inner = (
    <>
      <span className="btn-glass grid size-11 place-items-center group-active:scale-[0.96]">{children}</span>
      <span className="whitespace-nowrap text-[11px] font-medium leading-none text-foreground/85">{label}</span>
    </>
  );
  const look = "group flex w-full flex-col items-center gap-1.5 rounded-lg py-0.5 outline-offset-2 disabled:opacity-60";
  return (
    <li className="w-1/5 max-w-[76px]">
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} title={title} className={look}>
          {inner}
        </a>
      ) : (
        <button type="button" onClick={onClick} disabled={disabled} title={title} className={look}>
          {inner}
        </button>
      )}
    </li>
  );
}

/** A phone screen with a photo in it: the story. */
function StoryIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="2.5" width="14" height="19" rx="3" />
      <path d="M8.5 14.5 11 11.5l2 2.2 1-1 1.7 1.8" />
      <circle cx="14.2" cy="8.6" r=".6" fill="currentColor" />
    </svg>
  );
}

const PAPER = "#F5ECE1";
const INK = "#2B1E1F";

/** The name on the paper, and where and when. */
function Caption({ target }: { target: ShareTarget }) {
  return (
    <span className="flex h-[38px] flex-col justify-center overflow-hidden px-0.5" style={{ color: INK }}>
      <span className="truncate font-accent text-[11px] font-normal leading-tight">{target.title}</span>
      {target.meta && <span className="mt-0.5 truncate text-[10px] leading-tight opacity-70">{target.meta}</span>}
    </span>
  );
}

function Postcard({
  target,
  turned,
  onTurn,
  copied,
}: {
  target: ShareTarget;
  turned: boolean;
  onTurn: () => void;
  copied: boolean;
}) {
  const { t } = useT();
  const { photos, url, kind } = target;
  const three = kind === "album" && photos.length >= 3;
  const upright = !three && ratioOfPhoto(photos[0]) > 1;
  const size = upright ? "h-[260px] w-[174px]" : "h-[202px] w-[268px]";
  const qr = useMemo(() => qrPath(url), [url]);
  const lines = useMemo(() => addressLines(url), [url]);

  return (
    <div className="flex justify-center py-6 [perspective:1100px]">
      <div className={`sc-share-card relative ${size}`}>
        <button
          type="button"
          onClick={onTurn}
          aria-label={t(turned ? "share.turnBack" : "share.turn")}
          aria-pressed={turned}
          data-turned={turned || undefined}
          className="relative block size-full text-left transition-transform duration-[650ms] ease-[cubic-bezier(0.3,1.25,0.45,1)] [transform-style:preserve-3d] data-turned:[transform:rotateY(180deg)]"
        >
          {/* The front. */}
          <span
            aria-hidden={turned}
            className="absolute inset-0 flex flex-col rounded-[3px] p-2 pb-0 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.9)] [-webkit-backface-visibility:hidden] [backface-visibility:hidden]"
            style={{ background: PAPER }}
          >
            {three ? (
              <span className="grid min-h-0 flex-1 grid-cols-3 gap-[3px]">
                {photos.slice(0, 3).map((p) => (
                  <PhotoFrame key={p.src} ladder={p.ladder} src={p.src} thumbhash={p.thumbhash} alt="" sizes="90px" priority className="h-full" />
                ))}
              </span>
            ) : (
              <PhotoFrame
                ladder={photos[0]?.ladder}
                src={photos[0]?.src}
                thumbhash={photos[0]?.thumbhash}
                alt=""
                sizes="260px"
                priority
                className="min-h-0 flex-1"
              />
            )}
            <Caption target={target} />
          </span>

          {/* The back: a stamp, the address, the QR code. */}
          <span
            aria-hidden={!turned}
            className={`absolute inset-0 flex rounded-[3px] p-3 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.9)] [-webkit-backface-visibility:hidden] [backface-visibility:hidden] [transform:rotateY(180deg)] ${
              upright ? "flex-col-reverse gap-2.5" : "gap-3"
            }`}
            style={{ background: PAPER, color: INK }}
          >
            <span className={`flex items-center justify-center ${upright ? "" : "flex-1"}`}>
              {qr && (
                <svg role="img" aria-label={t("share.qr")} viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" className={upright ? "size-[106px]" : "size-[116px]"}>
                  <path d={qr.d} fill={INK} />
                </svg>
              )}
            </span>
            <span aria-hidden className={upright ? "h-px w-full" : "h-full w-px"} style={{ background: `${INK}40` }} />
            <span className={`flex min-w-0 flex-1 flex-col ${upright ? "" : "max-w-[46%]"}`}>
              <Stamp />
              <span className="mt-auto flex flex-col">
                {lines.map((line) => (
                  <span key={line} className="truncate border-b pb-[3px] pt-1.5 text-[10px] leading-tight" style={{ borderColor: `${INK}40` }}>
                    {line}
                  </span>
                ))}
              </span>
            </span>
          </span>
        </button>

        {copied && <Postmark word={t("share.copied")} />}

        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={onTurn}
          className="btn-glass absolute -bottom-3.5 -right-3.5 grid size-9 place-items-center"
          style={{ backgroundColor: "var(--card)" }}
        >
          {turned ? <Undo2 className="size-4" /> : <QrCode className="size-4" />}
        </button>
      </div>
    </div>
  );
}

/** Several chosen photos: up to three prints in a fan, and how many there are. */
function Prints({ target, copied, word }: { target: ShareTarget; copied: boolean; word: string }) {
  const shown = target.photos.slice(0, 3);
  const tilt = shown.length === 1 ? [-2] : shown.length === 2 ? [-7, 6] : [-10, 0, 10];
  return (
    <div className="relative flex justify-center py-7">
      {shown.map((p, i) => (
        <span
          key={p.src}
          className={`block ${i > 0 ? "-ml-9" : ""}`}
          style={{ transform: `translateY(${shown.length === 3 && i !== 1 ? 8 : 0}px) rotate(${tilt[i]}deg)`, zIndex: i === 1 ? 2 : 1 }}
        >
          <span
            className="sc-rise block h-[158px] w-[112px] rounded-[2px] p-1.5 pb-4 shadow-[0_14px_30px_-12px_rgba(0,0,0,0.9)]"
            style={{ background: PAPER, animationDelay: `${i * 70}ms` }}
          >
            <PhotoFrame ladder={p.ladder} src={p.src} thumbhash={p.thumbhash} alt="" sizes="110px" priority className="h-full" />
          </span>
        </span>
      ))}
      {copied && (
        <span className="absolute inset-y-7 left-1/2 w-[190px] -translate-x-1/2">
          <Postmark word={word} />
        </span>
      )}
    </div>
  );
}

const PERFORATED =
  "linear-gradient(#000 0 0) center / calc(100% - 4px) calc(100% - 4px) no-repeat, radial-gradient(circle 1.6px, #0000 97%, #000) -2.375px -2.3px / 4.75px 4.6px";

/** The site's smile on a stamp with cut edges. */
function Stamp() {
  return (
    <span
      aria-hidden
      className="ml-auto block h-[46px] w-[38px] shrink-0 p-[3px]"
      style={{
        background: "#fff",
        // Half-circles bitten out along every edge, the middle left whole.
        WebkitMask: PERFORATED,
        mask: PERFORATED,
      }}
    >
      <svg viewBox="0 0 32 40" className="size-full" style={{ background: "#B8334A" }}>
        <path d="M8 17 Q 16 27 24 17" fill="none" stroke="#F5ECE1" strokeWidth="3.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Comes down on the card when the link is copied, with the word in it. */
function Postmark({ word }: { word: string }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
      <svg viewBox="0 0 120 120" className="sc-share-mark size-[116px]" fill="none" stroke="#F5ECE1" strokeWidth="2.4">
        <circle cx="60" cy="60" r="55" fill="rgba(0,0,0,0.62)" />
        <circle cx="60" cy="60" r="39" strokeWidth="1.6" />
        <path id="sc-share-ring" d="M60 60 m-44.5 0 a44.5 44.5 0 1 1 89 0 a44.5 44.5 0 1 1 -89 0" stroke="none" />
        <text fill="#F5ECE1" stroke="none" fontSize="9" fontWeight="600" letterSpacing="1.15">
          <textPath href="#sc-share-ring" textLength="276" lengthAdjust="spacing">
            saycheeeeeze.studio, saycheeeeeze.studio,
          </textPath>
        </text>
        {/* As large as the inner ring holds: "Скопировано" is twice "Copied". */}
        <text x="60" y="64.5" textAnchor="middle" fill="#F5ECE1" stroke="none" fontSize={Math.min(13, 108 / word.length)} fontWeight="700">
          {word}
        </text>
      </svg>
    </span>
  );
}
