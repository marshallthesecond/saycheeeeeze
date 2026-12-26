"use client";

// Home's "Find your gallery" (2026-12-20), in the place of "Back up your
// photos" (PhotoDrive.tsx, put aside for now at Marshall's request).
//
// A client types their name; the private galleries listed in the picker whose
// name matches show under the box. Choosing one opens a code field right
// there, and the right code goes straight into the gallery. "Private
// galleries" opens the whole list (GalleryPickerSheet), as the card on the
// right does.
//
// What it searches is exactly what the picker already shows the world: the
// listed private galleries, by the name chosen for the list (list_label, else
// the title), with their date and count. Never a cover. An unlisted gallery
// cannot be found here, only opened from the link it was sent with, as before.
//
// Why the name first and the code second, and not a code alone: a passkey is
// checked against one gallery (unlock_gallery, rate-limited per gallery). A
// box that took a bare code and searched every gallery for it would let anyone
// try a code against all of them at once.

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, KeyRound, Lock, Search } from "lucide-react";
import { CARD } from "@/src/components/profile/RailCards";
import type { GalleryListing } from "@/src/lib/client-galleries";
import { useT } from "@/src/lib/i18n/LanguageProvider";

/** Lower case, no accents, single spaces: "Gulasal  Ахмедова" finds "gulasal ахмедова". */
function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** At most this many matches under the box; more means "keep typing". */
const SHOWN = 6;

type Status = "idle" | "checking" | "wrong" | "locked-out";

export default function FindGallery({
  galleries,
  onShowAll,
  className = "",
}: {
  galleries: GalleryListing[];
  onShowAll: () => void;
  className?: string;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const inputId = useId();
  const codeRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  const listed = useMemo(
    () => galleries.filter((g) => g.visibility === "private" && !g.expired),
    [galleries],
  );
  const q = fold(query);
  const matches = q ? listed.filter((g) => fold(g.label).includes(q)) : [];
  const shown = matches.slice(0, SHOWN);

  // The code field takes the focus when it opens.
  useEffect(() => {
    if (picked) codeRef.current?.focus();
  }, [picked]);

  const choose = (slug: string) => {
    setPicked((p) => (p === slug ? null : slug));
    setCode("");
    setStatus("idle");
  };

  const open = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked || !code.trim() || status === "checking") return;
    setStatus("checking");
    try {
      const res = await fetch("/api/galleries/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: picked, code }),
      });
      if (res.ok) {
        router.push(`/${locale}/galleries/${encodeURIComponent(picked)}`);
        return;
      }
      setStatus(res.status === 429 ? "locked-out" : "wrong");
    } catch {
      setStatus("wrong");
    }
  };

  return (
    <section aria-labelledby="find-h" className={`${CARD} flex flex-col gap-3.5 ring-1 ring-border ${className}`}>
      <div className="flex flex-col gap-1">
        <h2 id="find-h" className="text-xl font-bold tracking-tight">
          {t("home.find.title")}
        </h2>
        <p className="max-w-xl text-pretty text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
          {t("home.find.body")}
        </p>
      </div>

      <div className="flex flex-col gap-2 min-[420px]:flex-row">
        <div className="relative min-w-0 flex-1">
          <label htmlFor={inputId} className="sr-only">
            {t("home.find.search")}
          </label>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id={inputId}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPicked(null);
              setStatus("idle");
            }}
            placeholder={t("home.find.placeholder")}
            autoComplete="off"
            enterKeyHint="search"
            aria-controls={`${inputId}-results`}
            // Typed text stays 16px on a phone (smaller makes iOS zoom in);
            // the placeholder is a short hint at 13px, so it fits beside the button.
            className="h-10 w-full rounded-md bg-background pl-9 pr-3 text-base ring-1 ring-input placeholder:text-[13px] placeholder:text-muted-foreground sm:text-sm"
          />
        </div>
        <button
          type="button"
          onClick={onShowAll}
          className="btn-glass inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap px-4 text-[13px] font-semibold text-foreground"
        >
          <Lock aria-hidden className="size-3.5 text-accent-warm" />
          {t("home.privateGalleries")}
        </button>
      </div>

      <div id={`${inputId}-results`} aria-live="polite">
        {q && shown.length === 0 && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">{t("home.find.none")}</p>
        )}
        {shown.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {shown.map((g) => {
              const on = picked === g.slug;
              return (
                <li key={g.slug} className={`rounded-md ring-1 ${on ? "bg-foreground/[0.06] ring-foreground/25" : "ring-border"}`}>
                  <button
                    type="button"
                    aria-expanded={on}
                    onClick={() => choose(g.slug)}
                    className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition hover:bg-foreground/[0.05]"
                  >
                    <Lock aria-hidden className="size-4 shrink-0 text-accent-warm" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold leading-snug [overflow-wrap:anywhere]">{g.label}</span>
                      <span className="text-[12px] text-muted-foreground">
                        {[g.dateLabel, t("gate.photos", { n: g.photoCount })].filter(Boolean).join(", ")}
                      </span>
                    </span>
                    <ChevronRight
                      aria-hidden
                      className={`size-4 shrink-0 text-muted-foreground transition ${on ? "rotate-90" : ""}`}
                    />
                  </button>
                  {on && (
                    <form onSubmit={open} className="flex flex-col gap-2 px-3 pb-3">
                      <label htmlFor={`${inputId}-code`} className="text-[12px] font-medium text-muted-foreground">
                        {t("gate.codeLabel")}
                      </label>
                      <div className="flex gap-2">
                        <div className="relative min-w-0 flex-1">
                          <KeyRound aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                          <input
                            ref={codeRef}
                            id={`${inputId}-code`}
                            value={code}
                            onChange={(e) => {
                              setCode(e.target.value);
                              if (status === "wrong") setStatus("idle");
                            }}
                            placeholder={t("gate.placeholder")}
                            autoComplete="off"
                            autoCapitalize="characters"
                            spellCheck={false}
                            aria-invalid={status === "wrong"}
                            disabled={status === "locked-out"}
                            className="h-10 w-full rounded-md bg-background pl-9 pr-3 text-base tracking-wider ring-1 ring-input placeholder:tracking-normal placeholder:text-muted-foreground aria-[invalid=true]:ring-destructive sm:text-sm"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={!code.trim() || status === "checking" || status === "locked-out"}
                          className="btn-glass-primary h-10 shrink-0 whitespace-nowrap px-4 text-[13px] font-semibold disabled:opacity-60"
                        >
                          {status === "checking" ? t("gate.checking") : t("gate.open")}
                        </button>
                      </div>
                      {status === "wrong" && <p role="alert" className="text-[12px] text-destructive">{t("gate.wrong")}</p>}
                      {status === "locked-out" && <p role="alert" className="text-[12px] text-destructive">{t("gate.tooMany")}</p>}
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {matches.length > SHOWN && (
          <p className="mt-2 text-[12px] text-muted-foreground">{t("home.find.more", { n: matches.length - SHOWN })}</p>
        )}
      </div>
    </section>
  );
}
